# Oculaa Photo Booth — Event & Wedding Photo Booth System

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Electron](https://img.shields.io/badge/Electron-Desktop-47848F?logo=electron&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20DB-3ECF8E?logo=supabase&logoColor=white)

A full-stack desktop and web-connected event photo booth application built with **React**, **Node.js (Express & Socket.io)**, **Electron**, and **Supabase**. It watches tethered camera folders in real time, automatically composites captured photos onto customizable templates using **Sharp**, and supports instant OS-level printing and email sharing.

---

## Key Features

- **Real-Time Camera Folder Watching**: Automatically detects new images captured by DSLR/tethered cameras via `chokidar`.
- **Automated Image Compositing**: High-speed photo resizing, cropping, and template overlay rendering (`DT_01.png`–`DT_04.png` or custom layouts) powered by `sharp`.
- **Live WebSocket Sync**: Instant bi-directional event updates between the backend server and UI using `socket.io`.
- **Hybrid Desktop & Web Support**: Run natively as a cross-platform desktop application via **Electron** (`main.cjs`) or as a local web server with a React client.
- **Cloud Authentication**: Secure user sign-up, login, session persistence, and password recovery powered by **Supabase**.
- **Instant Print & Email Delivery**: Direct printer integration alongside automated guest photo delivery via `nodemailer`.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite, Axios, Socket.io Client, Supabase JS |
| **Backend** | Node.js, Express, Socket.io, Sharp, Chokidar, Multer, Nodemailer |
| **Desktop Wrapper** | Electron (`main.cjs`, `preload.cjs`) |
| **Authentication** | Supabase Auth |

---

## Project Structure

```text
photoBooth-main/
├── backend/
│   ├── defaults/          # Default overlay templates (DT_01.png - DT_04.png)
│   ├── server.js          # Express + Socket.io server, file watcher & image processor
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx        # Main photo booth interface & template slot configurator
│   │   ├── Auth.jsx       # Login / Registration UI
│   │   ├── UpdatePassword.jsx
│   │   └── supabaseClient.js
│   └── package.json
├── main.cjs               # Electron main process
├── preload.cjs            # Electron preload bridge
└── package.json
```

---

## Getting Started

### Prerequisites
- **Node.js** (v18+ recommended) and **npm**
- A **Supabase** project (Project URL & Anon Public Key)

### 1. Configure Environment Variables
Create a `.env` file inside the `frontend/` directory:
```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### 2. Install & Run the Backend
```bash
cd backend
npm install
npm run dev
```
The backend server starts on `http://localhost:5000` and automatically initializes the `camera_folder/`, `templates/`, and `outputs/` directories.

### 3. Install & Run the Frontend
```bash
cd frontend
npm install
npm run dev
```
Open the local Vite development URL (typically `http://localhost:5173`) in your browser.

---

## Usage Workflow
1. Sign in with your Supabase account credentials.
2. Choose a built-in template or upload a custom overlay PNG and define photo slot coordinates.
3. Point your camera tethering software to save captures into `backend/camera_folder` (or the Electron `userData/camera_folder` directory).
4. Newly captured photos are automatically composited, previewed on screen, and ready for instant printing or email delivery.
