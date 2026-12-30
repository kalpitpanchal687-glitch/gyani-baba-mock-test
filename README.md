# Gyani Baba (જ્ઞાની બાબા) — Mock Test Android App

Topic-wise Mock Test Android application built by **Gyani Baba**.

## Features
- **PDF / Text Upload → Auto Mock Test**: Reads text-based `.pdf` and `.txt` files (Gujarati & English) and automatically creates topic-wise mock tests with 4 options (`A, B, C, D`).
- **Anti-Repeat Option Rotation**: Shuffles `A, B, C, D` on every test attempt and retake so the correct answer never repeats on the same option letter — while always keeping the exact correct answer from the uploaded PDF/text.
- **Topic-wise Folders**: Organizes tests inside folders (e.g., `સર્વનામ`, `સમાસ`, `ગુજરાતનો ઇતિહાસ`).
- **0.25 Negative Marking & Result Breakdown**: Calculates Correct, Wrong (`-0.25` each), Skipped, Final Score, Percentage, Time Taken, Answer Review, and WhatsApp Share.
- **Admin vs Student Modes**:
  - **Student Mode**: Login with Gmail or Mobile OTP and only take mock tests and view results (no edit/upload/delete access).
  - **Admin Mode**: Protected by Admin Gmail/Mobile + Security PIN to upload PDF/Text, manage folders/tests/questions, change logo/branding/negative marking, and export/import backups.

## Download APK
Download the latest signed Android APK (`v1.0.2`, Android 7.0+ / API 24–35) from the **Releases** section of this repository.

## Rebuild Locally
```bash
./build_apk.sh
```
