# Phone Access

HomeVault is designed for browser access from Android phones, tablets, and desktop browsers. No native mobile app is required.

## Same Wi-Fi Access

1. Make sure the phone and laptop are on the same trusted private Wi-Fi.
2. Make sure Windows marks the network as Private.
3. Start HomeVault.
4. Open the network URL printed at startup, for example:

   ```text
   http://192.168.1.25:5050
   ```

5. Log in with the local HomeVault account.

## Camera Uploads

The mobile upload button will support the browser file picker and camera capture where the browser allows it.

## Cloudflare Tunnel Access (Away from Home / Mobile Data)

For access away from home (on cellular 4G/5G data or a different Wi-Fi network):

1. Start HomeVault on your laptop.
2. Run PowerShell script:
   ```powershell
   .\scripts\enable-remote-access.ps1
   ```
3. Open the secure HTTPS URL (e.g. `https://your-tunnel.trycloudflare.com`) on your iPhone or Android phone.

## Common Problems

- Phone is on mobile data instead of Wi-Fi.
- Phone is on guest Wi-Fi and cannot reach the laptop.
- Windows network is marked Public.
- Firewall Private rule is missing.
- Laptop IP changed.
- Laptop is asleep.
- HomeVault is stopped.
- Storage partition is disconnected.
