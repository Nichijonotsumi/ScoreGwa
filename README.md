# ScoreGwa

**ScoreGwa** is a comprehensive academic toolkit that runs entirely in your browser. It helps students calculate scores, track subject grades, compute their GWA, and organize academic records over time.

Deployed Using Vercel.com at [acadcalc.vercel.app](https://acadcalc.vercel.app/)

## Features

### Class Scheduler (homepage)
Build your weekly class timetable. Add each class with its course name or code, units, days, start and end time, room, and an optional instructor. Overlapping classes are flagged, and your total units are added up for you. Turn on the reminder to be notified at 6 PM when you have class the next day (while ScoreGwa is open in your browser).

### Score Calculator
Check your current percentage and see exactly what you need to hit specific targets (60%, 70%, 80%, or a custom goal). Results update live as you type, and scores can be sent directly to the Grade Calculator.

### Grade Calculator
Break down your performance by subject. Customize category weights (Activities, Quizzes, Exams, or custom categories), add unlimited subjects, and rename everything inline. Finished subjects can be hidden to keep your workspace clean.

### GWA Calculator
Compute your General Weighted Average using the standard 1.00–5.00 college grading scale. Supports both unit-weighted and simple average calculations, with input validation to prevent invalid grades.

### Academic Records
Save subjects to organized folders to track your performance across semesters. Restore saved data back to your workspace when needed, and delete folders you no longer need.

## Android APK
Package the app with [WebToApp](https://github.com/shiaho777/web-to-app) (HTML app type, with `index.html`) to get class reminders even when the app is closed. Before building, in **Special settings > System Bridge**, turn on **Notification API Bridge** and keep **NativeBridge Interface** and its **Scheduled Notification** option on, and use the System WebView engine. Allow notifications when the app first opens. Reminders are set 30 days ahead each time you open the app, and a phone restart clears them until you open it again.

## Design & UX
- **Dark & Light Modes**: Switch between "Midnight" and "Clean Light" themes.
- **Customizable**: Choose your accent color (Violet, Indigo, Purple, Fuchsia, Emerald), adjust text scale, and switch between Comfortable or Compact layouts.
- **Mobile-Ready**: Bottom navigation bar and touch-friendly inputs make it work great on phones.
- **Auto-Saving**: All data is saved to `localStorage` automatically.

## Tech Stack
- Single-file HTML/JS application
- Tailwind CSS for styling, built into `index.html` along with the Inter font so the app works offline. After using a Tailwind class that is new to the app, open `tools/build-styles.html` in a browser (with internet) and choose `index.html` to rebuild the styles
- Vanilla JavaScript
- jsdom for testing
