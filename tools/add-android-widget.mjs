// Baut das CentPilot-Widget in das (per „npx cap add android“ erzeugte) Android-Projekt ein.
// Aufruf (nach cap add/sync): node tools/add-android-widget.mjs
// Quelle: native/android-widget/ (Java + Ressourcen). Das Android-Projekt selbst liegt nicht im Repo.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'native/android-widget');
const app = path.join(root, 'native/android/app/src/main');
if (!fs.existsSync(app)) throw new Error('Android-Projekt fehlt: erst „npx cap add android“ in native/ ausführen');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'native/capacitor.config.json'), 'utf8')).appId;
const javaDir = path.join(app, 'java', ...pkg.split('.'));
fs.mkdirSync(javaDir, { recursive: true });
for (const f of fs.readdirSync(path.join(src, 'java'))) {
  const code = fs.readFileSync(path.join(src, 'java', f), 'utf8').replace(/^package [\w.]+;/m, `package ${pkg};`);
  fs.writeFileSync(path.join(javaDir, f), code); // MainActivity wird ersetzt (registriert das Widget-Plugin)
}
for (const dir of fs.readdirSync(path.join(src, 'res'))) {
  fs.mkdirSync(path.join(app, 'res', dir), { recursive: true });
  for (const f of fs.readdirSync(path.join(src, 'res', dir))) fs.copyFileSync(path.join(src, 'res', dir, f), path.join(app, 'res', dir, f));
}
const mf = path.join(app, 'AndroidManifest.xml');
let xml = fs.readFileSync(mf, 'utf8');
if (!xml.includes('.CentPilotWidget')) {
  if (!xml.includes('</application>')) throw new Error('AndroidManifest.xml: </application> nicht gefunden');
  xml = xml.replace('</application>', `    <receiver android:name=".CentPilotWidget" android:exported="false" android:label="@string/cp_widget_name">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/cp_widget_info" />
        </receiver>
    </application>`);
  fs.writeFileSync(mf, xml);
}
console.log('Android-Widget eingebaut (' + pkg + ')');
