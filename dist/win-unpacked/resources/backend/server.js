import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import chokidar from 'chokidar';
import sharp from 'sharp';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import multer from 'multer';
import os from 'os';

// --- Setup __dirname equivalent for ES Modules ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- 1. Initialize Express ---
const app = express();
const PORT = Number(process.env.PORT) || 5000;
app.use(cors());
app.use(express.json());

const deepEqual = (a, b) => {
    if (a === b) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]));
};

// --- Admin Mode Detection Middleware ---
// Checks for ?admin=true / x-admin, or ?dev=true / x-dev-mode for DEV mode
const adminMiddleware = (req, res, next) => {
    req.isAdmin = req.query.admin === 'true' || req.headers['x-admin'] === 'true' || req.query.dev === 'true' || req.headers['x-dev-mode'] === 'true';
    next();
};
app.use(adminMiddleware);

// --- 2. Define folder paths and ensure they exist ---
const cameraFolder = process.env.CAMERA_FOLDER || path.join(__dirname, 'camera_folder');
const templatesFolder = path.join(__dirname, 'templates');
const defaultsFolder = path.join(__dirname, 'defaults');
const outputsFolder = path.join(__dirname, 'outputs');
const thumbnailsFolder = process.env.THUMBNAILS_FOLDER || path.join(__dirname, 'thumbnails');
const lutsFolder = process.env.LUTS_FOLDER || path.join(__dirname, 'luts');
const configFilePath = process.env.CONFIG_PATH || path.join(__dirname, 'config.json');

[cameraFolder, templatesFolder, defaultsFolder, outputsFolder, thumbnailsFolder, lutsFolder].forEach(folder => {
    if (!fs.existsSync(folder)) {
        console.log(`Creating directory: ${folder}`);
        fs.mkdirSync(folder, { recursive: true });
    }
});

// --- In-memory store for template configurations (can be replaced by reading config.json) ---
let templateConfigs = {};
// Load existing config on startup
if (fs.existsSync(configFilePath)) {
    try {
        const data = fs.readFileSync(configFilePath, 'utf8');
        templateConfigs = JSON.parse(data);
        console.log('Loaded template configurations from config.json');
    } catch (err) {
        console.error('Error reading config.json:', err);
    }
}
// Ensure LUT settings exist with safe defaults
if (typeof templateConfigs.lutEnabled !== 'boolean') templateConfigs.lutEnabled = false;
if (templateConfigs.activeLut === undefined) templateConfigs.activeLut = null;
if (typeof templateConfigs.lutIntensity !== 'number') templateConfigs.lutIntensity = 100;

// Always synchronize the defaultTemplateList with the contents of the defaults folder on startup
try {
    if (fs.existsSync(defaultsFolder)) {
        const defaultFiles = fs.readdirSync(defaultsFolder).filter(file => /\.(jpe?g|png)$/i.test(file));
        const currentList = templateConfigs.defaultTemplateList || [];
        // Check if the list in the config is different from the actual files on disk
        if (JSON.stringify(currentList.sort()) !== JSON.stringify(defaultFiles.sort())) {
            console.log('Synchronizing default templates list with defaults folder...');
            templateConfigs.defaultTemplateList = defaultFiles;
            fs.writeFileSync(configFilePath, JSON.stringify(templateConfigs, null, 2));
        }
    }
} catch (err) {
    console.error('Error synchronizing default templates:', err);
}

// --- Default configuration for the main template to prevent errors on first run ---
const DEFAULT_TEMPLATE_CONFIG = {
    'temp_1.png': {
        areas: [{ x: 100, y: 100, width: 1000, height: 1000 }],
        texts: [{ id: 'title', text: 'Happy Wedding', x: 600, y: 1300, fontSize: 80, color: '#000000', fontFamily: 'Cursive' }]
    },
    'temp_1.jpg': {
        areas: [{ x: 100, y: 100, width: 1000, height: 1000 }],
        texts: [{ id: 'title', text: 'Happy Wedding', x: 600, y: 1300, fontSize: 80, color: '#000000', fontFamily: 'Cursive' }]
    },
    'temp_2.png': {
        areas: [{ x: 100, y: 100, width: 1000, height: 700 }, { x: 100, y: 850, width: 1000, height: 700 }],
        texts: [{ id: 'title', text: 'Sweet Memories', x: 600, y: 1650, fontSize: 70, color: '#000000', fontFamily: 'Arial' }]
    },
    'temp_2.jpg': {
        areas: [{ x: 100, y: 100, width: 1000, height: 700 }, { x: 100, y: 850, width: 1000, height: 700 }],
        texts: [{ id: 'title', text: 'Sweet Memories', x: 600, y: 1650, fontSize: 70, color: '#000000', fontFamily: 'Arial' }]
    },
    'temp_3.png': {
        areas: [{ x: 100, y: 100, width: 480, height: 600 }, { x: 620, y: 100, width: 480, height: 600 }, { x: 100, y: 750, width: 1000, height: 700 }],
        texts: [{ id: 'title', text: 'Thank You!', x: 600, y: 1600, fontSize: 80, color: '#000000', fontFamily: 'Times New Roman' }]
    },
    'temp_3.jpg': {
        areas: [{ x: 100, y: 100, width: 480, height: 600 }, { x: 620, y: 100, width: 480, height: 600 }, { x: 100, y: 750, width: 1000, height: 700 }],
        texts: [{ id: 'title', text: 'Thank You!', x: 600, y: 1600, fontSize: 80, color: '#000000', fontFamily: 'Times New Roman' }]
    }
};

const getDisplayText = (t) => {
    const lines = (t.text || '').split('\n');
    const toRoman = (num) => {
        const lookup = {M:1000,CM:900,D:500,CD:400,C:100,XC:90,L:50,XL:40,X:10,IX:9,V:5,IV:4,I:1};
        let roman = '', i;
        for (i in lookup) { while (num >= lookup[i]) { roman += i; num -= lookup[i]; } }
        return roman;
    };
    return lines.map((line, idx) => {
        if (t.listType === 'bullet') return `• ${line}`;
        if (t.listType === 'circle') return `◦ ${line}`;
        if (t.listType === 'square') return `■ ${line}`;
        if (t.listType === 'star') return `★ ${line}`;
        if (t.listType === 'number') return `${idx + 1}. ${line}`;
        if (t.listType === 'roman_lower') return `${toRoman(idx + 1).toLowerCase()}. ${line}`;
        if (t.listType === 'roman_upper') return `${toRoman(idx + 1)}. ${line}`;
        return line;
    });
};

// --- Thumbnail generation for fast gallery/preview loading ---
const THUMB_WIDTH = 700;

const generateThumbnail = async (srcPath, name) => {
    try {
        let pipeline = sharp(srcPath).rotate().resize({ width: THUMB_WIDTH, fit: 'inside', withoutEnlargement: true });
        if (shouldApplyLut()) {
            const lut = getCachedLut(templateConfigs.activeLut);
            if (lut) {
                const { data, info } = await pipeline.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
                const graded = applyLutToBuffer(data, info, lut);
                pipeline = sharp(graded, { raw: { width: info.width, height: info.height, channels: info.channels } });
            }
        }
        await pipeline.jpeg({ quality: 80 }).toFile(path.join(thumbnailsFolder, name));
        console.log(`🖼️ Thumbnail generated: ${name}${shouldApplyLut() ? ' (LUT applied)' : ''}`);
    } catch (err) {
        console.error(`Thumbnail failed for ${name}:`, err.message);
    }
};

const ensureExistingThumbnails = () => {
    try {
        const files = fs.readdirSync(cameraFolder).filter(f => /\.(jpe?g|png)$/i.test(f));
        files.forEach(f => {
            const thumbPath = path.join(thumbnailsFolder, f);
            const srcPath = path.join(cameraFolder, f);
            if (!fs.existsSync(thumbPath)) {
                generateThumbnail(srcPath, f);
            }
        });
    } catch (err) {
        console.error('Thumbnail startup scan failed:', err.message);
    }
};


// --- Helper for Overlaying SVG Text ---
const buildTextOverlay = (texts, width, height) => {
    if (!texts || texts.length === 0) return null;
    let svgContent = `<svg width="${width}" height="${height}">`;
    
    // 1. Generate Definitions for Gradients
    svgContent += `<defs>`;
    for (const t of texts) {
        if (t.fillType === 'gradient') {
            const angle = t.gradientAngle || 90;
            const x1 = Math.round(50 + Math.cos((angle - 180) * Math.PI / 180) * 50);
            const y1 = Math.round(50 + Math.sin((angle - 180) * Math.PI / 180) * 50);
            const x2 = Math.round(50 + Math.cos(angle * Math.PI / 180) * 50);
            const y2 = Math.round(50 + Math.sin(angle * Math.PI / 180) * 50);
            svgContent += `<linearGradient id="grad_${t.id}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">
                              <stop offset="0%" stop-color="${t.color || '#000'}" />
                              <stop offset="100%" stop-color="${t.color2 || '#fff'}" />
                           </linearGradient>`;
        }
    }
    svgContent += `</defs>`;

    for (const t of texts) {
        const fontFamily = t.fontFamily || 'Arial';
        const align = t.textAlign || 'center';
        let textAnchor = 'middle';
        if (align === 'left') textAnchor = 'start';
        else if (align === 'right') textAnchor = 'end';
        
        const letterSpacing = t.letterSpacing || 0;
        const lineHeight = t.lineHeight || 1.2;
        const fw = t.fontWeight === 'normal' ? 'normal' : 'bold';
        const fs_style = t.fontStyle || 'normal';
        const td = t.textDecoration || 'none';
        const size = t.fontSize || 50;
        const lines = getDisplayText(t);
        const effects = t.effects || {};

        const drawTextLayer = (fill, stroke, strokeWidth, dx, dy) => {
            let layerContent = `<text x="${t.x + dx}" y="${t.y + dy}" font-size="${size}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" font-family="${fontFamily}" font-weight="${fw}" font-style="${fs_style}" text-decoration="${td}" text-anchor="${textAnchor}" dominant-baseline="middle" letter-spacing="${letterSpacing}px">`;
            for (let i = 0; i < lines.length; i++) {
                const safeText = lines[i].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
                layerContent += `<tspan x="${t.x + dx}" dy="${i === 0 ? '0' : `${lineHeight}em`}">${safeText}</tspan>`;
            }
            layerContent += `</text>`;
            return layerContent;
        };

        let nodeContent = '';
        let finalFill = t.fillType === 'gradient' ? `url(#grad_${t.id})` : (t.color || '#000000');
        let mainStroke = 'none';
        let mainStrokeWidth = 0;

        // Render Base Background if enabled
        if (effects.background?.enabled) {
            const bgC = effects.background.color ?? '#ffff00';
            nodeContent += `<filter id="bg_${t.id}" x="-10%" y="-10%" width="120%" height="120%"><feFlood flood-color="${bgC}" result="bg" /><feMerge><feMergeNode in="bg"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
            // The text element later will need filter="url(#bg_id)"
        }

        // Render Effects layers (Back to Front)
        if (effects.echo?.enabled) { 
            const d1 = effects.echo.distance ?? 5; 
            const r = (effects.echo.angle ?? 45) * Math.PI / 180;
            const c = effects.echo.color ?? '#000000';
            nodeContent += drawTextLayer('rgba(0,0,0,0.4)', 'none', 0, Math.cos(r)*d1*2, Math.sin(r)*d1*2); 
            nodeContent += drawTextLayer(c, 'none', 0, Math.cos(r)*d1, Math.sin(r)*d1); 
        }
        if (effects.drop?.enabled) { 
            const d = effects.drop.distance ?? 5;
            const r = (effects.drop.angle ?? 45) * Math.PI / 180;
            const c = effects.drop.color ?? '#000000';
            nodeContent += drawTextLayer(c, 'none', 0, Math.cos(r)*d, Math.sin(r)*d); 
        }
        if (effects.glow?.enabled) { 
            const intensity = effects.glow.intensity ?? 10;
            const c = effects.glow.color ?? '#ff0000';
            nodeContent += drawTextLayer(c, c, intensity, 0, 0); 
        }
        if (effects.splice?.enabled) { 
            const d = effects.splice.distance ?? 5;
            const r = (effects.splice.angle ?? 45) * Math.PI / 180;
            const c = effects.splice.color ?? '#000000';
            const thick = effects.splice.thickness ?? 2;
            nodeContent += drawTextLayer(c, 'none', 0, Math.cos(r)*d, Math.sin(r)*d); 
            mainStroke = t.color || '#000'; mainStrokeWidth = thick; finalFill = 'none';
        }
        if (effects.neon?.enabled) { 
            const c = effects.neon.color ?? '#ff00ff';
            nodeContent += drawTextLayer(c, c, size*0.1, 0, 0); 
            nodeContent += drawTextLayer(c, c, size*0.05, 0, 0); 
            finalFill = '#ffffff'; 
        }
        if (effects.glitch?.enabled) { 
            nodeContent += drawTextLayer('cyan', 'none', 0, size*0.04, 0); 
            nodeContent += drawTextLayer('red', 'none', 0, -size*0.04, 0); 
        }
        
        if (effects.outline?.enabled && !effects.hollow?.enabled && !effects.splice?.enabled) {
            const c = effects.outline.color ?? '#000000';
            const thick = effects.outline.thickness ?? 2;
            nodeContent += drawTextLayer(c, c, thick, 0, 0); 
        }
        if (effects.hollow?.enabled) {
            mainStroke = t.color || '#000'; mainStrokeWidth = effects.hollow.thickness ?? 2; finalFill = 'none';
        }

        // Main Text Layer
        let txt = drawTextLayer(finalFill, mainStroke, mainStrokeWidth, 0, 0);
        if (effects.background?.enabled) {
            let txt = drawTextLayer(finalColor, 'none', 0, 0, 0);
            txt = txt.replace('<text ', `<text filter="url(#bg_${t.id})" `);
        }
        nodeContent += txt;

        svgContent += `<g id="${t.id}">${nodeContent}</g>`;
    }
    svgContent += `</svg>`;
    return Buffer.from(svgContent);
};


// --- 3. Serve folders as static assets ---
app.get('/photos/:name', (req, res) => {
    try {
        const name = decodeURIComponent(req.params.name);
        const src = path.join(cameraFolder, path.basename(name));
        if (!fs.existsSync(src)) { console.error('photo not found', src); return res.status(404).json({ error: 'not found' }); }
        if (!shouldApplyLut()) return res.sendFile(src);
        const lut = getCachedLut(templateConfigs.activeLut);
        if (!lut) { console.log('LUT missing for', templateConfigs.activeLut); return res.sendFile(src); }
        sharp(src).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true })
            .then(({ data, info }) => {
                const graded = applyLutToBuffer(data, info, lut);
                if (!Buffer.isBuffer(graded)) throw new Error('applyLutToBuffer did not return a Buffer');
                return sharp(graded, { raw: { width: info.width, height: info.height, channels: info.channels } }).jpeg({ quality: 90 }).toBuffer();
            })
            .then(buf => { if (!buf || !buf.length) throw new Error('empty graded buffer'); res.set('Content-Type', 'image/jpeg'); res.end(buf); })
            .catch(err => { console.error('graded photo failed', err.message); res.sendFile(src); });
    } catch (err) {
        console.error('photo route error', err.message);
        res.status(500).json({ error: 'photo error' });
    }
});
app.use('/outputs', express.static(outputsFolder));
app.use('/templates', express.static(templatesFolder));
app.use('/defaults', express.static(defaultsFolder));
app.use('/thumbnails', express.static(thumbnailsFolder));

// Handle browser requests for favicon.ico to prevent 404 errors in the console.
app.get('/favicon.ico', (req, res) => res.status(204).send());

// --- Multer Setup for Template Uploads ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const { isDefault } = req.body;
        const destFolder = isDefault === 'true' ? defaultsFolder : templatesFolder;
        cb(null, destFolder);
    },
    filename: (req, file, cb) => cb(null, file.originalname)
});
const upload = multer({ storage: storage });

// --- 4. Set up HTTP server and Socket.io ---
const httpServer = createServer(app);
const io = new Server(httpServer, {
    cors: {
        origin: [
            "http://localhost:5173", // React App URL (Vite dev default)
            "http://localhost:5174", // React App URL (Vite dev alternative)
            "http://127.0.0.1:5173",
            "http://127.0.0.1:5174",
            "http://localhost:5000", // Backend URL
            "http://127.0.0.1:5000"
        ],
        methods: ["GET", "POST"],
        credentials: true
    }
});

let watcher = null;
let recentPhotos = [];
let lastSessionUpdate = Date.now(); // To strictly track array updates

function startWatcher(folderPath) {
    if (watcher) {
        console.log('Stopping previous file watcher...');
        watcher.close();
    }

    if (!fs.existsSync(folderPath)) {
        console.error(`Error: The specified camera folder does not exist: ${folderPath}`);
        console.log('File watcher not started. Please set a valid camera folder path in Setup Mode.');
        return;
    }

    console.log(`Starting to watch for new photos in: ${folderPath}`);
    watcher = chokidar.watch(folderPath, {
        ignoreInitial: true,
        usePolling: true,
        interval: 500,
        awaitWriteFinish: {
            stabilityThreshold: 500,
            pollInterval: 100
        },
        ignorePermissionErrors: true // Prevents crashes on restricted system folders
    }).on('all', (event, filePath) => {
        if (event !== 'add' && event !== 'change') return;
        const fileName = path.basename(filePath);
        
        // Ignore non-image files (like temporary files created by camera software)
        if (!/\.(jpe?g|png)$/i.test(fileName)) {
            return;
        }
        
        console.log(`📸 New photo detected: ${fileName}`);

        // Copy the file to the internal 'camera_folder' to be served statically
        const destinationPath = path.join(cameraFolder, fileName);
        
        const handleSuccessfulAdd = (name) => {
            // Remove existing entry to prevent duplicates on 'change' event
            const existingIndex = recentPhotos.findIndex(p => p.name === name);
            if (existingIndex !== -1) {
                recentPhotos.splice(existingIndex, 1);
            }

            const newPhoto = {
                name: name,
                path: name,
                timestamp: Date.now()
            };
            recentPhotos.unshift(newPhoto);
            
            lastSessionUpdate = Date.now(); // Notify frontend that a change happened

            // Emit the event with the URL that points to the internal folder
            io.emit('NEW_PHOTO', {
                url: `http://localhost:${PORT}/photos/${name}`,
                name: name
            });
        };

        const inProgress = new Set();
        // Function to retry copying if the file is locked by the camera software
        const copyWithRetry = async (src, dest, retries = 20, delay = 1000) => {
            const base = path.basename(dest);
            if (inProgress.has(base)) return;
            inProgress.add(base);
            try {
                if (path.resolve(src) === path.resolve(dest)) {
                    console.log(`✅ File is already in the camera folder. Skipping copy.`);
                    generateThumbnail(dest, base).then(() => handleSuccessfulAdd(fileName));
                    return;
                }
                // ensure dest dir exists
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                // wait for stable size > 0
                let lastSize = -1, stable = 0;
                for (let i = 0; i < 30; i++) {
                    try {
                        const st = fs.statSync(src);
                        if (st.size > 0 && st.size === lastSize) { stable++; if (stable >= 2) break; }
                        else { stable = 0; lastSize = st.size; }
                    } catch (e) {}
                    await new Promise(r => setTimeout(r, 500));
                }
                const srcSize = fs.statSync(src).size;
                console.log(`src size=${srcSize} code/errno pending`);

                const doCopy = async () => {
                    try {
                        await fs.promises.copyFile(src, dest);
                    } catch (err) {
                        console.error(`copyFile failed code=${err.code} errno=${err.errno} syscall=${err.syscall} srcSize=${srcSize}`);
                        if (['UNKNOWN','EBUSY','EPERM','EACCES'].includes(err.code)) {
                            // fallback stream copy
                            const tmp = dest + '.tmp';
                            await new Promise((resolve, reject) => {
                                const rs = fs.createReadStream(src);
                                const ws = fs.createWriteStream(tmp);
                                rs.on('error', reject);
                                ws.on('error', reject);
                                ws.on('finish', resolve);
                                rs.pipe(ws);
                            });
                            fs.renameSync(tmp, dest);
                        } else {
                            throw err;
                        }
                    }
                };

                let attempts = retries;
                while (attempts > 0) {
                    try {
                        await doCopy();
                        break;
                    } catch (err) {
                        console.error(`copy attempt failed code=${err.code} errno=${err.errno} syscall=${err.syscall} srcSize=${srcSize}`);
                        attempts--;
                        if (attempts <= 0) throw err;
                        await new Promise(r => setTimeout(r, delay));
                    }
                }
                console.log(`✅ Copied ${fileName} to internal camera folder for serving.`);
                generateThumbnail(dest, base).then(() => handleSuccessfulAdd(fileName));
            } catch (err) {
                console.error(`❌ Error copying file after retries: code=${err.code} errno=${err.errno} syscall=${err.syscall}`);
            } finally {
                inProgress.delete(base);
            }
        };
        copyWithRetry(filePath, destinationPath);
    }).on('error', (error) => {
        console.error(`Watcher error (ignoring): ${error.message}`);
    });
}

// --- 6. GET endpoint to fetch installed Windows printers ---
app.get('/api/printers', (req, res) => {
    const command = 'powershell.exe -Command "Get-Printer | Select-Object -ExpandProperty Name"';
    exec(command, (error, stdout, stderr) => {
        if (error) {
            console.error(`Error fetching printers: ${error.message}`);
            return res.status(500).json({ error: 'Failed to fetch printers.' });
        }
        if (stderr) console.error(`PowerShell stderr: ${stderr}`);
        const printers = stdout.split(/\r?\n/).filter(p => p.trim() !== '');
        res.json(printers);
    });
});

// --- NEW: GET endpoint to list available templates ---
app.get('/api/templates', (req, res) => {
    try {
        const customFiles = fs.readdirSync(templatesFolder)
            .filter(file => /\.(jpe?g|png)$/i.test(file));

        const defaultFiles = fs.readdirSync(defaultsFolder)
            .filter(file => /\.(jpe?g|png)$/i.test(file));

        const allFiles = [...new Set([...customFiles, ...defaultFiles])]; // Combine and remove duplicates
        res.json(allFiles);
    } catch (err) {
        console.error("Could not list the template directories.", err);
        res.status(500).json({ error: 'Failed to read template directories.' });
    }
});

// --- NEW: POST endpoint to upload a new template ---
app.post('/api/templates/upload', upload.single('template'), async (req, res) => {
    const { isDefault } = req.body; // 'true' or 'false' as a string
    const filename = req.file.filename;

    // Admin-only: uploading to default templates
    if (isDefault === 'true' && !req.isAdmin) {
        // Delete the uploaded file
        fs.unlink(req.file.path, () => {});
        return res.status(403).json({ error: 'Admin access required to upload default templates.' });
    }

    if (isDefault === 'true' && !templateConfigs.defaultTemplateList) {
        templateConfigs.defaultTemplateList = [];
    }
    if (isDefault === 'true' && !templateConfigs.defaultTemplateList.includes(filename)) {
        templateConfigs.defaultTemplateList.push(filename);
        // No need to write to file here, will be handled by the config save on the frontend
    }
    res.status(200).json({ success: true, message: `Template '${filename}' uploaded successfully.` });
});

// --- UPDATED: POST endpoint to save configuration ---
app.post('/api/config', (req, res) => {
    const newConfig = req.body;

    if (!newConfig || typeof newConfig !== 'object' || Array.isArray(newConfig)) {
        return res.status(400).json({ error: 'Invalid configuration payload.' });
    }

    // Defaults are either listed in defaultTemplateList or stored in defaults/.
    // Only reject when a default entry in the payload actually differs from the
    // stored config: the frontend may send just the edited template or the full
    // merged config, and unchanged defaults must not block custom-template saves.
    const isDefaultTemplate = (templateName) =>
        (templateConfigs.defaultTemplateList || []).includes(templateName) ||
        fs.existsSync(path.join(defaultsFolder, templateName));

    if (!req.isAdmin) {
        const modifiedDefaultTemplates = Object.keys(newConfig).filter((key) =>
            isDefaultTemplate(key) && !deepEqual(newConfig[key], templateConfigs[key])
        );
        if (modifiedDefaultTemplates.length > 0) {
            return res.status(403).json({ error: 'Admin access required to modify default template areas/text/shapes.' });
        }
    }

    // Merge so a partial save (the edited template only) preserves every other entry.
    templateConfigs = { ...templateConfigs, ...newConfig };
    // Persist to file
    fs.writeFile(configFilePath, JSON.stringify(templateConfigs, null, 2), (err) => {
        if (err) {
            console.error('Error writing to config.json:', err);
            return res.status(500).json({ error: 'Failed to save configuration file.' });
        }
        console.log(`Configuration saved.`);
        res.status(200).json({ success: true, message: `Configuration saved.` });
    });
});

// --- NEW: Admin status check endpoint ---
app.get('/api/admin/status', (req, res) => {
    res.json({ isAdmin: req.isAdmin === true });
});

// --- NEW: Endpoint to set the camera folder path ---
app.post('/api/camera-folder', (req, res) => {
    const { folderPath } = req.body;
    if (!folderPath) {
        return res.status(400).json({ error: 'folderPath is required.' });
    }

    if (!fs.existsSync(folderPath)) {
        return res.status(400).json({ error: `The specified folder does not exist: ${folderPath}` });
    }

    templateConfigs.cameraFolderPath = folderPath;

    fs.writeFile(configFilePath, JSON.stringify(templateConfigs, null, 2), (err) => {
        if (err) {
            console.error('Error writing to config.json:', err);
            return res.status(500).json({ error: 'Failed to save configuration file.' });
        }
        console.log(`Camera folder path updated to: ${folderPath}`);
        startWatcher(folderPath); // Restart the watcher with the new path
        res.status(200).json({ success: true, message: `Camera folder path set to: ${folderPath}` });
    });
});

// --- NEW: GET endpoint to browse folder natively via backend (Windows only) ---
app.get('/api/browse-folder', (req, res) => {
    // This uses PowerShell to open a native Windows folder picker on top of other windows
    const command = `powershell.exe -NoProfile -Command "Add-Type -AssemblyName System.windows.forms; $folderBrowser = New-Object System.Windows.Forms.FolderBrowserDialog; $folderBrowser.Description = 'Select Camera Output Folder'; $folderBrowser.RootFolder = [System.Environment+SpecialFolder]::MyComputer; $result = $folderBrowser.ShowDialog((New-Object System.Windows.Forms.Form -Property @{TopMost = $true})); if ($result -eq [System.Windows.Forms.DialogResult]::OK) { $folderBrowser.SelectedPath }"`;
    
    exec(command, (error, stdout, stderr) => {
        if (error) {
            console.error(`Error opening folder dialog: ${error.message}`);
            return res.status(500).json({ error: 'Failed to open folder dialog.' });
        }
        const selectedPath = stdout.trim();
        res.json({ selectedPath });
    });
});

// --- NEW: GET endpoint to list directories for web-based folder browser ---
app.get('/api/directories', (req, res) => {
    let targetDir;
    try {
        targetDir = path.resolve(req.query.dir || os.homedir());
        if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
            targetDir = os.homedir();
        }
        targetDir = path.resolve(targetDir);
    } catch (err) {
        targetDir = os.homedir();
    }

    try {
        const items = fs.readdirSync(targetDir, { withFileTypes: true });
        // Get only directories, hide hidden folders (starting with .)
        const directories = items
            .filter(item => item.isDirectory() && !item.name.startsWith('.'))
            .map(item => item.name);

        const parentDir = path.resolve(targetDir, '..');
        res.json({ currentDir: path.resolve(targetDir), directories, parentDir: path.resolve(parentDir) });
    } catch (err) {
        res.status(500).json({ error: 'Failed to read directory: ' + err.message });
    }
});

// --- NEW: DELETE endpoint to remove a template ---
app.delete('/api/templates/:templateName', (req, res) => {
    const { templateName } = req.params;

    // Security: Prevent path traversal attacks.
    if (templateName.includes('..') || templateName.includes('/') || templateName.includes('\\')) {
        return res.status(400).json({ error: 'Invalid template name.' });
    }

    const isDefault = (templateConfigs.defaultTemplateList || []).includes(templateName);
    
    // Admin-only: deleting default templates
    if (isDefault && !req.isAdmin) {
        return res.status(403).json({ error: 'Admin access required to delete default templates.' });
    }

    const folder = isDefault ? defaultsFolder : templatesFolder;
    const templatePath = path.join(folder, templateName);

    // 1. Delete the image file from the 'templates' folder.
    fs.unlink(templatePath, (err) => {
        if (err && err.code !== 'ENOENT') { // Ignore "file not found" errors, but log others.
            console.error(`Error deleting template file ${templatePath}:`, err);
            // We can still proceed to ensure the config is also cleaned up.
        }

        // 2. Delete the configuration entry from memory and the config.json file.
        if (templateConfigs[templateName]) {
            delete templateConfigs[templateName];
        }
        // 3. Also remove from the default template list if it exists there
        if (templateConfigs.defaultTemplateList) {
            templateConfigs.defaultTemplateList = templateConfigs.defaultTemplateList.filter(t => t !== templateName);
        }
        
            fs.writeFile(configFilePath, JSON.stringify(templateConfigs, null, 2), (writeErr) => {
                if (writeErr) {
                    console.error('Error writing updated config.json:', writeErr);
                    return res.status(500).json({ error: 'Failed to update configuration file.' });
                }
                console.log(`Configuration and template file removed for ${templateName}.`);
                res.status(200).json({ success: true, message: `Template '${templateName}' deleted.` });
            });
        
    });
});

// --- NEW: GET endpoint to fetch all template configurations ---
app.get('/api/config', (req, res) => {
    // Merge the predefined defaults with customized in-memory config
    const mergedConfig = { ...DEFAULT_TEMPLATE_CONFIG, ...templateConfigs };
    res.status(200).json(mergedConfig);
});

// --- NEW: GET endpoint for latest photo polling ---
app.get('/api/latest-photo', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.status(200).json({ recent: recentPhotos, lastUpdate: lastSessionUpdate });
});

// --- NEW: POST endpoint to clear recent photos for a new session ---
app.post('/api/clear-session', (req, res) => {
    recentPhotos = [];
    lastSessionUpdate = Date.now();
    res.status(200).json({ success: true, message: 'Recent photos cleared for new session.' });
});

// --- NEW: DELETE endpoint to remove a specific photo ---
app.delete('/api/photos/:photoName', (req, res) => {
    const { photoName } = req.params;
    
    // Security: Prevent path traversal attacks
    if (photoName.includes('..') || photoName.includes('/') || photoName.includes('\\')) {
        return res.status(400).json({ error: 'Invalid photo name.' });
    }

    const photoPath = path.join(cameraFolder, photoName);
    const originalPhotoPath = templateConfigs.cameraFolderPath ? path.join(templateConfigs.cameraFolderPath, photoName) : null;

    const existingIndex = recentPhotos.findIndex(p => p.name === photoName);
    if (existingIndex !== -1) {
        recentPhotos.splice(existingIndex, 1);
    }

    fs.unlink(photoPath, (err) => {
        if (err && err.code !== 'ENOENT') {
            console.error(`Error deleting photo file ${photoPath}:`, err);
        }
        
        if (originalPhotoPath && fs.existsSync(originalPhotoPath)) {
            fs.unlink(originalPhotoPath, (err2) => {
                if (err2) console.error(`Error deleting original photo ${originalPhotoPath}:`, err2);
            });
        }

        lastSessionUpdate = Date.now(); // Notify frontend
        console.log(`🗑️ Photo deleted: ${photoName}`);
        res.status(200).json({ success: true, message: `Photo '${photoName}' deleted.` });
    });
});

// --- Area normalization: stored areas are percentages (0-100); convert to pixels using template dims ---
// Legacy pixel configs (width/height > 100) are treated as raw pixels for backward compatibility.
const normalizeArea = (area, tmplW, tmplH) => {
    const isPercent = area.width <= 100 && area.height <= 100 && area.x <= 100 && area.y <= 100 && area.width > 0 && area.height > 0;
    return {
        x: isPercent ? Math.round((area.x / 100) * tmplW) : Math.round(area.x),
        y: isPercent ? Math.round((area.y / 100) * tmplH) : Math.round(area.y),
        width: isPercent ? Math.round((area.width / 100) * tmplW) : Math.round(area.width),
        height: isPercent ? Math.round((area.height / 100) * tmplH) : Math.round(area.height),
    };
};

// --- Shared composite builder: photos UNDER the transparent template overlay ---
const buildComposite = async ({ guestPhotoNames, templateName, positions }) => {
    let config = templateConfigs[templateName];
    if (!config) config = DEFAULT_TEMPLATE_CONFIG[templateName];
    if (!config) throw new Error(`No configuration found for template: ${templateName}.`);

    let areas = config.areas;
    if (!areas && config.x !== undefined) {
        areas = [{ x: config.x, y: config.y, width: config.width, height: config.height }];
    }
    if (!areas || areas.length === 0) throw new Error(`Template configuration is invalid or missing selection areas.`);

    const isDefault = (templateConfigs.defaultTemplateList || []).includes(templateName);
    const folder = isDefault ? defaultsFolder : templatesFolder;
    const templatePath = path.join(folder, templateName);

    if (!fs.existsSync(templatePath)) throw new Error('Template not found.');

    const templateImage = sharp(templatePath);
    const templateMetadata = await templateImage.metadata();
    const templateStats = await templateImage.stats();
    const isOpaque = templateStats.isOpaque;
    const tmplW = templateMetadata.width;
    const tmplH = templateMetadata.height;

    const compositeOperations = [];
    if (isOpaque) compositeOperations.push({ input: templatePath, top: 0, left: 0 }); // opaque template as base

    const photosToMerge = guestPhotoNames.slice(0, areas.length);
    for (let i = 0; i < photosToMerge.length; i++) {
        const photoName = photosToMerge[i];
        const area = normalizeArea(areas[i], tmplW, tmplH);
        const position = positions && positions[i] ? positions[i] : { x: 50, y: 50 };
        const guestPhotoPath = path.join(cameraFolder, photoName); // original full-resolution file
        if (!fs.existsSync(guestPhotoPath)) continue;

        const imgMeta = await sharp(guestPhotoPath).metadata();
        const imgW = imgMeta.width;
        const imgH = imgMeta.height;
        const S = Math.max(area.width / imgW, area.height / imgH);
        const scaledW = Math.round(imgW * S);
        const scaledH = Math.round(imgH * S);
        let extractX = Math.round(((scaledW - area.width) * position.x) / 100);
        let extractY = Math.round(((scaledH - area.height) * position.y) / 100);
        extractX = Math.max(0, Math.min(extractX, scaledW - Math.round(area.width)));
        extractY = Math.max(0, Math.min(extractY, scaledH - Math.round(area.height)));

        const guestPhotoBuffer = await sharp(guestPhotoPath)
            .resize({ width: scaledW, height: scaledH })
            .extract({ left: extractX, top: extractY, width: Math.round(area.width), height: Math.round(area.height) })
            .toBuffer();

        compositeOperations.push({ input: guestPhotoBuffer, top: Math.round(area.y), left: Math.round(area.x) });
    }

    if (!isOpaque) compositeOperations.push({ input: templatePath, top: 0, left: 0 }); // transparent template overlay on top of photos

    const textOverlay = buildTextOverlay(config.texts, tmplW, tmplH);
    if (textOverlay) compositeOperations.push({ input: textOverlay, top: 0, left: 0 });

    return {
        sharpInstance: sharp({
            create: { width: tmplW, height: tmplH, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } }
        }).composite(compositeOperations),
        metadata: templateMetadata,
    };
};


// --- UPDATED: POST endpoint for PREVIEWING a merged image (in-memory) ---
app.post('/api/merge', async (req, res) => {
    const { guestPhotoNames, templateName, positions } = req.body;

    if (!guestPhotoNames || !Array.isArray(guestPhotoNames) || guestPhotoNames.length === 0 || !templateName) {
        return res.status(400).json({ error: 'guestPhotoNames array and templateName are required.' });
    }

    const isDefault = (templateConfigs.defaultTemplateList || []).includes(templateName);
    const folder = isDefault ? defaultsFolder : templatesFolder;
    const templatePath = path.join(folder, templateName);

    try {
        if (!fs.existsSync(templatePath)) {
            return res.status(404).json({ error: 'Template not found for preview.' });
        }

        console.log(`Generating merge preview for ${guestPhotoNames.join(', ')}...`);

        const { sharpInstance } = await buildComposite({ guestPhotoNames, templateName, positions });

        const outputBuffer = await sharpInstance.jpeg().toBuffer();

        const outputUrl = `data:image/jpeg;base64,${outputBuffer.toString('base64')}`;

        res.status(200).json({
            success: true,
            message: 'Merge preview generated successfully.',
            outputUrl: outputUrl,
        });

    } catch (error) {
        console.error('--- IMAGE MERGE PREVIEW ERROR ---', error);
        console.error(error);
        res.status(500).json({ error: 'Image processing failed.', details: error.message });
    }
});

const buildEmailContent = () => {
    const subject = 'Your Photo from KolomPure Photobooth';

    const text = [
        'Hi there! Thank you for stopping by the KolomPure Photobooth. Your photo is ready—attached to this email for you to keep and share.',
        '',
        'We hope you had a great time! Feel free to share your moment.',
        '',
        '© 2027 KolomPure Photobooth'
    ].join('\n');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>Your Photo from KolomPure Photobooth</title>
</head>
<body style="margin:0; padding:0; background-color:#f4f1ec; font-family:Arial, Helvetica, sans-serif; color:#2f2f2f;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f1ec; padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px; width:100%; background-color:#ffffff; border-radius:16px; overflow:hidden;">
          <tr>
            <td align="center" style="background-color:#f7f0e6; padding:28px 24px 24px 24px; border-top-left-radius:16px; border-top-right-radius:16px;">
              <div style="font-size:22px; line-height:1.3; font-weight:bold; color:#2f2f2f; letter-spacing:0.2px;">KolomPure Photobooth</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px 20px 28px;">
              <p style="margin:0 0 20px 0; font-size:16px; line-height:1.6; color:#333333; text-align:center;">Hi there! Thank you for stopping by the KolomPure Photobooth. Your photo is ready—attached to this email for you to keep and share.</p>
              <p style="margin:0; font-size:14px; line-height:1.6; color:#5b5b5b; text-align:center;">Your photo is attached to this email.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 28px 28px 28px;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#fbf8f3; border-radius:12px;">
                <tr>
                  <td style="padding:20px 24px; font-size:14px; line-height:1.6; color:#5b5b5b; text-align:center;">
                    We hope you had a great time! Feel free to share your moment.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:0 28px 28px 28px; font-size:12px; line-height:1.6; color:#8a8a8a;">
              © 2027 KolomPure Photobooth
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    return { subject, text, html };
  };

// --- NEW: POST endpoint for Emailing the image ---
app.post('/api/email', async (req, res) => {
    const { guestPhotoNames, templateName, positions, emailAddress } = req.body;

    if (!guestPhotoNames || !Array.isArray(guestPhotoNames) || guestPhotoNames.length === 0 || !templateName || !emailAddress) {
        return res.status(400).json({ error: 'guestPhotoNames array, templateName, and emailAddress are required.' });
    }

    // Dynamically import nodemailer to prevent crashing if the user hasn't installed it yet
    let nodemailer;
    try {
        nodemailer = (await import('nodemailer')).default;
    } catch (err) {
        console.error('Nodemailer not installed. Please run: npm install nodemailer');
        return res.status(500).json({ error: 'Nodemailer is missing. Please run "npm install nodemailer" in the backend folder.' });
    }

    const EMAIL_USER = process.env.GMAIL_USER || process.env.EMAIL_USER || '';
    const EMAIL_PASS = process.env.GMAIL_PASS || process.env.EMAIL_PASS || '';
    if (!EMAIL_USER || !EMAIL_PASS) {
        return res.status(500).json({ error: 'Email credentials not configured. Set GMAIL_USER and GMAIL_PASS environment variables in the backend.' });
    }

    const isDefault = (templateConfigs.defaultTemplateList || []).includes(templateName);
    const folder = isDefault ? defaultsFolder : templatesFolder;
    const templatePath = path.join(folder, templateName);
    const parsedGuestPhoto = path.parse(guestPhotoNames[0]);
    const outputPath = path.join(outputsFolder, `email_${Date.now()}_${parsedGuestPhoto.name}.jpg`);

    try {
        if (!fs.existsSync(templatePath)) return res.status(404).json({ error: 'Template not found.' });

        const { sharpInstance } = await buildComposite({ guestPhotoNames, templateName, positions });

        await sharpInstance.jpeg().toFile(outputPath);

        const outputBuffer = fs.readFileSync(outputPath);
        const outputUrl = `data:image/jpeg;base64,${outputBuffer.toString('base64')}`;

        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: EMAIL_USER,
                pass: EMAIL_PASS
            }
        });

        const emailContent = buildEmailContent();

        const mailOptions = {
            from: `"KolomPure Photobooth" <${EMAIL_USER}>`,
            to: emailAddress,
            subject: emailContent.subject,
            text: emailContent.text,
            html: emailContent.html,
            attachments: [{ filename: path.basename(outputPath), path: outputPath }]
        };

        await transporter.sendMail(mailOptions);
        console.log(`✅ Final image emailed to: ${emailAddress}`);
        res.status(200).json({ success: true, message: `Image emailed to ${emailAddress} and ready to save.`, outputUrl });
    } catch (error) {
        console.error('--- EMAIL PROCESS ERROR ---', error);
        res.status(500).json({ error: 'Email failed to send.', details: error.message, outputUrl });
    }
});

// --- UPDATED: POST endpoint for printing (saves and then prints) ---
app.post('/api/print', async (req, res) => {
    const { guestPhotoNames, templateName, printerName, copies = 1, positions } = req.body;

    if (!guestPhotoNames || !Array.isArray(guestPhotoNames) || guestPhotoNames.length === 0 || !templateName) {
        return res.status(400).json({ error: 'guestPhotoNames array and templateName are required.' });
    }

    const isDefault = (templateConfigs.defaultTemplateList || []).includes(templateName);
    const folder = isDefault ? defaultsFolder : templatesFolder;
    const templatePath = path.join(folder, templateName);
    const parsedGuestPhoto = path.parse(guestPhotoNames[0]);
    const outputPath = path.join(outputsFolder, `merged_${Date.now()}_${parsedGuestPhoto.name}.jpg`);

    try {
        if (!fs.existsSync(templatePath)) {
            return res.status(404).json({ error: 'Template not found for finalization.' });
        }

        const { sharpInstance } = await buildComposite({ guestPhotoNames, templateName, positions });

        await sharpInstance.jpeg().toFile(outputPath);

        console.log(`✅ Final image saved to: ${outputPath}`);

        let printCommand = printerName
            ? `Start-Process -FilePath "${outputPath}" -Verb PrintTo -ArgumentList '${printerName}'`
            : `Start-Process -FilePath "${outputPath}" -Verb Print`;

        const fullCommand = `powershell.exe -Command "& {${printCommand}}"`;
        
        const numCopies = parseInt(copies, 10);
        for(let i=0; i<numCopies; i++) {
             exec(fullCommand, (error, stdout, stderr) => {
                 if (error) console.error(`Print command failed (copy ${i+1}): ${error.message}`);
                 if (stderr) console.error(`Print command stderr: ${stderr}`);
                 if (!error) console.log(`🖨️ Print command sent for ${outputPath} (Copy ${i+1} of ${numCopies}).`);
             });
             if (i < numCopies - 1) {
                 await new Promise(resolve => setTimeout(resolve, 1000));
             }
        }

        res.status(200).json({ success: true, message: `Image saved to outputs and ${numCopies} print command(s) sent.` });
    } catch (error) {
        console.error('--- IMAGE FINALIZE ERROR ---', error);
        console.error(error);
        res.status(500).json({ error: 'Image finalization failed.', details: error.message });
    }
});

const lutCache = new Map();
function parseCube(text) {
    const lines = text.split(/\r?\n/);
    let size = 0, domainMin = [0,0,0], domainMax = [1,1,1];
    const data = [];
    for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const m = line.match(/^LUT_3D_SIZE\s+(\d+)/i);
        if (m) { size = parseInt(m[1], 10); continue; }
        const mn = line.match(/^DOMAIN_MIN\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)/i);
        if (mn) { domainMin = [parseFloat(mn[1]), parseFloat(mn[2]), parseFloat(mn[3])]; continue; }
        const mx = line.match(/^DOMAIN_MAX\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)/i);
        if (mx) { domainMax = [parseFloat(mx[1]), parseFloat(mx[2]), parseFloat(mx[3])]; continue; }
        const nums = line.split(/\s+/).map(parseFloat);
        if (nums.length >= 3 && !isNaN(nums[0])) data.push([nums[0], nums[1], nums[2]]);
    }
    return { size, domainMin, domainMax, data };
}
function getCachedLut(filename) {
    if (lutCache.has(filename)) return lutCache.get(filename);
    const fp = path.join(lutsFolder, filename);
    if (!fs.existsSync(fp)) { console.error('LUT file not found:', fp); return null; }
    const parsed = parseCube(fs.readFileSync(fp, 'utf8'));
    lutCache.set(filename, parsed);
    return parsed;
}
function shouldApplyLut() {
    return templateConfigs.lutEnabled === true && !!templateConfigs.activeLut;
}
function applyLutToBuffer(buf, info, lut) {
    if (!lut || !lut.size) return buf;
    try {
        const { width, height, channels } = info;
        const out = Buffer.from(buf);
        const size = lut.size, scale = size - 1;
        const dm = lut.domainMin, dM = lut.domainMax;
        for (let i = 0; i < width * height; i++) {
            const idx = i * channels;
            let r = out[idx] / 255, g = out[idx+1] / 255, b = out[idx+2] / 255;
            r = (r - dm[0]) / (dM[0] - dm[0]);
            g = (g - dm[1]) / (dM[1] - dm[1]);
            b = (b - dm[2]) / (dM[2] - dm[2]);
            r = Math.max(0, Math.min(1, r)); g = Math.max(0, Math.min(1, g)); b = Math.max(0, Math.min(1, b));
            const rf = r * scale, gf = g * scale, bf = b * scale;
            const r0 = Math.floor(rf), g0 = Math.floor(gf), b0 = Math.floor(bf);
            const r1 = Math.min(size-1, r0+1), g1 = Math.min(size-1, g0+1), b1 = Math.min(size-1, b0+1);
            const dr = rf - r0, dg = gf - g0, db = bf - b0;
            const i000 = ((b0 * size + g0) * size + r0);
            const i100 = ((b0 * size + g0) * size + r1);
            const i010 = ((b0 * size + g1) * size + r0);
            const i110 = ((b0 * size + g1) * size + r1);
            const i001 = ((b1 * size + g0) * size + r0);
            const i101 = ((b1 * size + g0) * size + r1);
            const i011 = ((b1 * size + g1) * size + r0);
            const i111 = ((b1 * size + g1) * size + r1);
            const c000 = lut.data[i000] || [r,g,b];
            const c100 = lut.data[i100] || [r,g,b];
            const c010 = lut.data[i010] || [r,g,b];
            const c110 = lut.data[i110] || [r,g,b];
            const c001 = lut.data[i001] || [r,g,b];
            const c101 = lut.data[i101] || [r,g,b];
            const c011 = lut.data[i011] || [r,g,b];
            const c111 = lut.data[i111] || [r,g,b];
            const lr = c000[0]*(1-dr)*(1-dg)*(1-db) + c100[0]*dr*(1-dg)*(1-db) + c010[0]*(1-dr)*dg*(1-db) + c110[0]*dr*dg*(1-db) + c001[0]*(1-dr)*(1-dg)*db + c101[0]*dr*(1-dg)*db + c011[0]*(1-dr)*dg*db + c111[0]*dr*dg*db;
            const lg = c000[1]*(1-dr)*(1-dg)*(1-db) + c100[1]*dr*(1-dg)*(1-db) + c010[1]*(1-dr)*dg*(1-db) + c110[1]*dr*dg*(1-db) + c001[1]*(1-dr)*(1-dg)*db + c101[1]*dr*(1-dg)*db + c011[1]*(1-dr)*dg*db + c111[1]*dr*dg*db;
            const lb = c000[2]*(1-dr)*(1-dg)*(1-db) + c100[2]*dr*(1-dg)*(1-db) + c010[2]*(1-dr)*dg*(1-db) + c110[2]*dr*dg*(1-db) + c001[2]*(1-dr)*(1-dg)*db + c101[2]*dr*(1-dg)*db + c011[2]*(1-dr)*dg*db + c111[2]*dr*dg*db;
            const intensity = (templateConfigs.lutIntensity || 100) / 100;
            out[idx] = Math.round((r*255)*(1-intensity) + (lr*255)*intensity);
            out[idx+1] = Math.round((g*255)*(1-intensity) + (lg*255)*intensity);
            out[idx+2] = Math.round((b*255)*(1-intensity) + (lb*255)*intensity);
        }
        return out;
    } catch (err) {
        console.error('applyLutToBuffer failed:', err.message);
        return buf;
    }
}

app.get('/api/luts', (req, res) => {
    const files = fs.readdirSync(lutsFolder).filter(f => /\.cube$/i.test(f));
    res.json({ files, lutEnabled: !!templateConfigs.lutEnabled, activeLut: templateConfigs.activeLut || null, lutIntensity: templateConfigs.lutIntensity ?? 100 });
});

const lutUpload = multer({ dest: lutsFolder, limits: { fileSize: 50 * 1024 * 1024 } });
app.post('/api/luts/upload', lutUpload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file' });
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== '.cube') { fs.unlinkSync(req.file.path); return res.status(400).json({ error: 'Only .cube files' }); }
    const safe = path.basename(req.file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
    const dest = path.join(lutsFolder, safe);
    fs.renameSync(req.file.path, dest);
    lutCache.delete(safe);
    res.json({ success: true, filename: safe });
});

app.post('/api/luts/settings', (req, res) => {
    const { lutEnabled, activeLut, lutIntensity } = req.body || {};
    if (typeof lutEnabled === 'boolean') templateConfigs.lutEnabled = lutEnabled;
    if (activeLut === null || typeof activeLut === 'string') templateConfigs.activeLut = activeLut;
    if (typeof lutIntensity === 'number') templateConfigs.lutIntensity = Math.max(0, Math.min(100, lutIntensity));
    fs.writeFileSync(configFilePath, JSON.stringify(templateConfigs, null, 2));
    try { fs.readdirSync(thumbnailsFolder).forEach(f => fs.unlinkSync(path.join(thumbnailsFolder, f))); } catch (e) {}
    try {
        const files = fs.readdirSync(cameraFolder).filter(f => /\.(jpe?g|png)$/i.test(f));
        files.forEach(f => generateThumbnail(path.join(cameraFolder, f), f));
    } catch (e) { console.error('regen thumbs failed', e); }
    io.emit('lutUpdated', { lutEnabled: templateConfigs.lutEnabled, activeLut: templateConfigs.activeLut, lutIntensity: templateConfigs.lutIntensity });
    res.json({ success: true });
});

app.delete('/api/luts/:filename', (req, res) => {
    const filename = path.basename(req.params.filename);
    const fp = path.join(lutsFolder, filename);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
    lutCache.delete(filename);
    if (templateConfigs.activeLut === filename) { templateConfigs.activeLut = null; templateConfigs.lutEnabled = false; fs.writeFileSync(configFilePath, JSON.stringify(templateConfigs, null, 2)); }
    res.json({ success: true });
});

// Root endpoint for health check
app.get('/', (req, res) => {
    res.send('Wedding Booth Backend is Running!');
});

httpServer.listen(PORT, () => {
    console.log(`🚀 Server is running on http://localhost:${PORT}`);
    ensureExistingThumbnails();
    // Start watcher on initial load if path is configured
    if (templateConfigs.cameraFolderPath) {
        startWatcher(templateConfigs.cameraFolderPath);
    } else {
        console.log('⚠️ Camera folder path not set. Please configure it via the app in "Template Setup" mode.');
    }
});
