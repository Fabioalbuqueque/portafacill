// PortaFácil — pipeline de build do APK de teste + link de download.
// Uso:  node build-apk.js
// Faz:  (1) npm run build   (2) cap sync android   (3) gradlew assembleDebug
//        (4) copia o APK para a raiz e para apk-download/
//        (5) publica a pasta apk-download na Vercel e mostra o link de download
// Cada melhoria commitada deve passar por aqui para atualizar o APK de teste.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const apkName = 'portafacil.apk';
const apkSource = 'android/app/build/outputs/apk/debug/app-debug.apk';

function run(cmd, opts = {}) {
  console.log('\n$ ' + cmd);
  execSync(cmd, { stdio: 'inherit', cwd: root, ...opts });
}

try {
  // 1. Build Angular
  run('npm run build');

  // 2. Sincroniza assets para Android
  run('npx cap sync android');

  // 3. Gera o APK debug. Gradle 9.8 exige JDK 17+; usa o JDK 21 local.
  const jdk21 = path.join(process.env.USERPROFILE || 'C:/Users/Fabio', '.jdk21');
  const gradleEnv = { ...process.env };
  if (fs.existsSync(path.join(jdk21, 'bin', 'java.exe'))) {
    gradleEnv.JAVA_HOME = jdk21;
    gradleEnv.PATH = path.join(jdk21, 'bin') + ';' + (process.env.PATH || '');
  }
  const androidDir = path.join(root, 'android');
  const gradlewBat = path.join(androidDir, 'gradlew.bat');
  run('cmd /c "' + gradlewBat + '" assembleDebug', { cwd: androidDir, env: gradleEnv });

  // 4. Copia para a raiz e para apk-download/
  fs.mkdirSync('apk-download', { recursive: true });
  fs.copyFileSync(path.join(root, apkSource), path.join(root, apkName));
  fs.copyFileSync(path.join(root, apkSource), path.join(root, 'apk-download', apkName));
  console.log('\n✅ APK copiado para ' + apkName + ' e apk-download/' + apkName);

  // 5. Publica na Vercel e extrai o link
  const out = execSync(
    'npx --yes vercel deploy apk-download --yes --prod',
    { cwd: root, encoding: 'utf8' }
  );
  let url = '';
  // O Vercel devolve "Production URL: https://...vercel.app" no final da saída
  const m = out.match(/Production URL:\s*(https:\/\/[a-z0-9.-]+\.vercel\.app)/i);
  if (m) url = m[1];
  if (!url) {
    const m2 = out.match(/https:\/\/[a-z0-9.-]+\.vercel\.app/i);
    url = m2 ? m2[0] : '(ver saída acima)';
  }
  console.log('\n==== LINK PARA BAIXAR O APK ===');
  console.log('Página:  ' + url + '/');
  console.log('APK:     ' + url + '/' + apkName);
} catch (e) {
  console.error('\nFALHOU:', e.message);
  process.exit(1);
}
