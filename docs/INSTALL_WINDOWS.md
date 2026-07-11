# Windows Install

This is the beginner-friendly installation guide for a local Windows laptop.

## 1. Create an NTFS Partition Separately

Create or choose a dedicated NTFS partition for HomeVault data. Do not format or resize disks from HomeVault scripts.

Recommended data location:

```text
D:\PersonalServer
```

## 2. Create the Data Folder

Create:

```text
D:\PersonalServer
```

The setup script will create subfolders:

```text
storage\originals
storage\thumbnails
storage\recycle-bin
database
backups
logs
config
temp
```

## 3. Install Node.js

Install a current LTS version of Node.js for Windows. The setup script will check the version before installing dependencies.

## 4. Run Setup Script

```powershell
.\scripts\setup-windows.ps1
```

The script:

- Check Node.js.
- Check/create storage directories.
- Install npm dependencies.
- Generate a secure session secret.
- Create `.env` if missing.
- Run database migrations.
- Builds the frontend and backend.

## 5. Create the First Admin Account

Open:

```text
http://localhost:5050
```

Follow the first-run setup screen to create the admin username, password, and optional recovery codes.

## 6. Find Laptop IP

HomeVault startup will print:

```text
HomeVault running:
Local: http://localhost:5050
Network: use .\scripts\create-firewall-rule.ps1 from an elevated PowerShell window to enable Private Wi-Fi LAN access.
```

For LAN access, run PowerShell as Administrator:

```powershell
.\scripts\create-firewall-rule.ps1
```

The script creates a Private-profile firewall rule and a LAN portproxy to `127.0.0.1:5050`. It does not bind the Node backend to `0.0.0.0` and does not create a Public-profile rule.

## 7. Access from Phone

On the phone:

1. Connect to the same trusted private Wi-Fi.
2. Open the printed network URL.
3. Log in to HomeVault.

If Tailscale is configured, open the private HTTPS tailnet URL instead.

## 8. Configure Laptop Sleep Settings

For reliable access, configure Windows so the laptop does not sleep while plugged in and serving files.

## 9. Test Uploads

Upload a small test file first. Download it back and confirm it opens. Then test a photo upload from the phone.

## 10. Create First External Backup

Connect an external drive and run:

```powershell
.\scripts\backup.ps1 -Destination E:\HomeVaultBackups
```

Partition storage is not a backup. Use a separate physical drive.
