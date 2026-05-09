@echo off
cd /d "C:\Users\svirasamy\OneDrive - Shoprite Checkers (Pty) Limited\Documents\Claude Code Projects\sa-car-scraper"
"C:\Program Files\nodejs\node.exe" --experimental-sqlite scraper.js >> "logs\task-scheduler.log" 2>&1
