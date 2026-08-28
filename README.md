# Online Course Platform (Student)

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Run development server:
   ```bash
   npm run dev
   ```

3. Open `http://localhost:3000`

## Features

- **Authentication**: Login with `student` / `password`.
- **Dashboard**: View enrolled classes and progress.
- **Course Player**: 
    - Watch video content (HLS/MP4).
    - Navigate course units.
    - View/Create private notes (synced to video time).
    - Take quizzes and get immediate feedback.

## Tech Stack

- Nuxt 3 (Vue 3)
- PrimeVue (UI Components)
- Pinia (State Management)
- Video.js (Video Player)
- Vitest (Unit Testing)

## Project Structure

- `pages/`: Application routes.
- `components/`: Reusable Vue components.
- `stores/`: Pinia state stores.
- `server/api/`: server utilities.
- `specs/`: Project specifications and tasks.