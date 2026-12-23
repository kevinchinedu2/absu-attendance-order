# ABSU Attendance Order

Digital Attendance Order web application for **Abia State University, Uturu (ABSU)**.

## Features
- **Login & Register**: Soft neumorphic authentication cards (email + password for login; full academic registration profile with dynamic ABSU Faculty → Department selection).
- **Dashboard**: Slate-tinted neumorphic workspace with four side-by-side modules (**Lecturers**, **Student Attendance**, **Course Rep / Assistant**, **History**).
- **Strict Campus Verification**:
  - **Lecturers**: Location scan inside Abia State University, Uturu (`5.8225°N, 7.3965°E`, `1.8 km` radius) **first**, then live camera photo capture & scan.
  - **Student Attendance**: Live camera photo capture & scan **first**, then GPS verification inside ABSU Uturu.
  - **Course Rep / Assistant Course Rep**: Schedule the day's courses (type custom or quick-pick), return end-of-day to check off lecturers who attended, sign off, verify location + photo, and lock.
- **Immutable History & PDF Export**: Locked records with SHA-256 integrity hash, coordinates, timestamp, photo, and digital signature. Downloads genuine `.pdf` files offline via a zero-dependency PDF 1.4 generator (`pdf-export.js`).
- **Profile, Menu & Settings**: Profile mirrors registration data with a **2 updates per academic session** limit; Settings includes a **Dark / Light Mode** toggle and GPS distance checker.

## Running Locally
Open `index.html` through a local HTTP server (required for camera & geolocation permissions in browsers):

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Single-File Bundle
To rebuild the standalone HTML bundle (`dist/absu_attendance_order.html`):

```bash
python3 bundle.py
```

## Notes
- Hosting over **HTTPS** (e.g., GitHub Pages) is required for mobile/desktop browsers to allow Camera and GPS location access.
- Accounts, drafts, profile edit counts, and verified records currently persist locally in `localStorage`.
