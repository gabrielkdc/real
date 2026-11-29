const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const SI_PACKAGE = 'com.silentguardian.si';
const SI_PACKAGE_ADD = 'add(com.silentguardian.si.SiPackage())';
const SI_SERVICE = `${SI_PACKAGE}.SiService`;

const REQUIRED_PERMISSIONS = [
  'android.permission.RECORD_AUDIO',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MICROPHONE',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.WAKE_LOCK',
];

const GRADLE_DEPENDENCIES = [
  "implementation files('libs/sherpa-onnx-2.0.3.aar')",
  "implementation 'com.alphacephei:vosk-android:0.3.75@aar'",
  "implementation 'net.java.dev.jna:jna:5.18.1@aar'",
];

const NO_COMPRESS_EXTENSIONS = [
  'onnx',
  'fst',
  'mdl',
  'dubm',
  'mat',
  'int',
  'ie',
  'stats',
  'conf',
  'json',
];

function copyDirSync(source, destination) {
  if (!fs.existsSync(source)) {
    return;
  }
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(from, to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

function withSiFiles(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const platformRoot = modConfig.modRequest.platformProjectRoot;
      const nativeRoot = path.join(projectRoot, 'native');
      const appMain = path.join(platformRoot, 'app', 'src', 'main');
      for (const required of ['assets/si/campplus.onnx', 'assets/si/vosk/am/final.mdl', 'libs/sherpa-onnx-2.0.3.aar']) {
        if (!fs.existsSync(path.join(nativeRoot, required))) {
          throw new Error(`SI asset missing: ${required}. Run npm run prepare:si before building.`);
        }
      }
      const rules = path.join(platformRoot, 'app', 'proguard-rules.pro');
      const siRules = '\n# SI native reflection and Android JNA compatibility\n-dontwarn java.awt.**\n-keep class com.sun.jna.** { *; }\n-keep class org.vosk.** { *; }\n-keep class com.k2fsa.sherpa.onnx.** { *; }\n';
      if (!fs.readFileSync(rules, 'utf8').includes('# SI native reflection')) {
        fs.appendFileSync(rules, siRules);
      }

      copyDirSync(
        path.join(nativeRoot, 'si'),
        path.join(appMain, 'java', 'com', 'silentguardian', 'si')
      );
      copyDirSync(
        path.join(nativeRoot, 'assets', 'si'),
        path.join(appMain, 'assets', 'si')
      );
      copyDirSync(
        path.join(nativeRoot, 'libs'),
        path.join(platformRoot, 'app', 'libs')
      );

      return modConfig;
    },
  ]);
}

function withSiManifest(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] ?? [];
    const declared = new Set(
      manifest['uses-permission'].map((item) => item.$['android:name'])
    );
    for (const permission of REQUIRED_PERMISSIONS) {
      if (!declared.has(permission)) {
        manifest['uses-permission'].push({ $: { 'android:name': permission } });
      }
    }

    const application = manifest.application?.[0];
    if (application) {
      application.service = application.service ?? [];
      const hasService = application.service.some(
        (item) => item.$['android:name'] === SI_SERVICE
      );
      if (!hasService) {
        application.service.push({
          $: {
            'android:name': SI_SERVICE,
            'android:exported': 'false',
            'android:foregroundServiceType': 'microphone',
            'android:stopWithTask': 'false',
          },
        });
      }
    }

    return modConfig;
  });
}

function withSiGradle(config) {
  return withAppBuildGradle(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    if (!contents.includes('sherpa-onnx-2.0.3.aar')) {
      contents = contents.replace(
        /dependencies\s*\{/,
        (match) => `${match}\n    ${GRADLE_DEPENDENCIES.join('\n    ')}`
      );
    }

    if (!contents.includes('noCompress')) {
      const noCompress = NO_COMPRESS_EXTENSIONS.map((ext) => `'${ext}'`).join(
        ', '
      );
      contents = contents.replace(
        /androidResources\s*\{/,
        (match) => `${match}\n        noCompress ${noCompress}`
      );
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
}

function withSiMainApplication(config) {
  return withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;

    if (!contents.includes(SI_PACKAGE_ADD)) {
      if (contents.includes('// add(MyReactNativePackage())')) {
        contents = contents.replace(
          '// add(MyReactNativePackage())',
          SI_PACKAGE_ADD
        );
      } else if (contents.includes('// packages.add(MyReactNativePackage())')) {
        contents = contents.replace(
          '// packages.add(MyReactNativePackage())',
          SI_PACKAGE_ADD.replace('add(', 'packages.add(')
        );
      } else {
        throw new Error(
          'withSiNative: no se encontro el punto de registro de SiPackage en MainApplication'
        );
      }
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
}

module.exports = function withSiNative(config) {
  config = withSiFiles(config);
  config = withSiManifest(config);
  config = withSiGradle(config);
  config = withSiMainApplication(config);
  return config;
};
