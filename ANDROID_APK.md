# 打包成 Android APK 說明

目前這個網頁開發環境沒有內建 Java、Gradle 與 Android SDK，無法直接在此產生 `.apk` 安裝檔。我已為您準備好 **Capacitor Android 設定檔**（`capacitor.config.json`）與 **自動打包流程**（`.github/workflows/build-android-apk.yml`），您可用以下任一方式取得可安裝的 APK：

## 方法一：免安裝環境（推薦，使用 GitHub Actions 自動打包）

1. 將本專案同步／推送到您的 GitHub 儲存庫。
2. 進入 GitHub 儲存庫的 **Actions** 頁面，會自動觸發 **Build Android APK**（也可手動點擊 `Run workflow`）。
3. 等待約 3–5 分鐘建置完成後，在該次執行的 **Artifacts** 區塊下載 `OU-ASCII-Camera-debug-apk`，解壓縮即可取得 `OU-ASCII-Camera-debug.apk` 安裝至 Android 手機。

## 方法二：使用本機 Android Studio 打包

需先安裝 Node.js 20+、JDK 21 與 Android Studio：

```bash
npm install
npm run build
npm install --no-save @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7
npx cap add android
npx cap sync android
```

開啟 `android/app/src/main/AndroidManifest.xml`，確認在 `<manifest>` 內加入相機權限：

```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-feature android:name="android.hardware.camera" android:required="false" />
```

接著執行：

```bash
npx cap open android
```

在 Android Studio 中點選 **Build → Build Bundle(s) / APK(s) → Build APK(s)**，即可產出安裝檔。

## 方法三：立即在手機測試（免打包）

直接用 Android Chrome 開啟本預覽網址，點擊「**安裝到手機**」加入主畫面，即可先以全螢幕 PWA 形式測試即時前後鏡頭與所有五種濾鏡模式。
