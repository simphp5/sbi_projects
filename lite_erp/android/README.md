# SBI Office Android app (apktool project)

`smali/com/shivbharat/sbioffice/` is the app code: MainActivity (WebView on /sbi_office), Bridge (JavaScript `SBIApp`),
ReminderReceiver (alarm notifications with sound), Push + PushTask (1.2: asks `sbi_office_punch?act=push` every few minutes
and rings new notifications), BootReceiver (restarts the checks after a phone restart / app update), PermAsk (1.3: asks for camera, location, notification permission again).

Build: `java -jar apktool.jar b android -o unaligned.apk`, align (4-byte), then sign with apksigner using the
`sbi-office.keystore` key (alias `sbioffice`). The keystore is not in git; the same key must sign every update.
