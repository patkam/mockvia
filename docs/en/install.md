# Install Mockvia

**English** · [ไทย](../th/install.md)

The installer has everything the app needs, so you do not install Node.js. Mockvia runs only on your computer: there is no account, and it sends nothing out except requests you forward to a real API and specs you load from a URL.

## Download

Open [Releases](https://github.com/patkam/mockvia/releases) and download the file for your computer. If the page is empty, the first version is not out yet, and you can [build the app from source](../../README.md#develop).

| Computer                                  | File                              |
| ----------------------------------------- | --------------------------------- |
| Windows 10 or 11 (x64)                    | `Mockvia_<version>_x64_en-US.msi` |
| Mac with Apple silicon, macOS 14 or later | `Mockvia_<version>_aarch64.dmg`   |
| Mac with Intel, macOS 14 or later         | `Mockvia_<version>_x64.dmg`       |

To see which Mac you have, open the Apple menu and choose About This Mac. An M chip is Apple silicon.

## Install on Windows

1. Open the `.msi` file. The installer is not signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.
2. Follow the steps. Windows asks for administrator permission.
3. Open Mockvia from the Start menu.

The app shows its pages with Microsoft WebView2, which Windows 10 and 11 normally have. If it is missing, the installer downloads it, which needs the internet.

## Install on macOS

1. Open the `.dmg` file and drag Mockvia to Applications.
2. Open Mockvia. The app is not notarized by Apple, so macOS blocks it the first time. Close that message.
3. Open **System Settings > Privacy & Security**, scroll to Security, and choose **Open Anyway** within an hour of trying to open the app.
4. Enter your password. After this, Mockvia opens like any other app.

Only do this for a file from the Releases page above. To check that a download is complete, compare its SHA-256 with `SHA256SUMS.txt` on the same page.

## Try the example

Download `shop-demo.zip` from the release and unzip it. In Mockvia, choose **Open a project** and pick the `shop-demo` folder.

## Update or remove

There is no automatic update. To update, install the newer file over the old one.

To remove Mockvia on Windows, use **Settings > Apps > Installed apps**. On macOS, quit Mockvia and move it from Applications to the Trash. Your projects are ordinary folders, and they stay.

## Install the command line

The `mockvia` command is for developers and CI, and the app does not need it. It needs Node.js 22.18 or later. Download `mockvia-<version>.tgz` from the release, then:

```sh
npm install --global ./mockvia-0.1.0.tgz
mockvia --help
```

Next: [Quick start](quick-start.md)
