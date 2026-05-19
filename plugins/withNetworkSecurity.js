const { withAndroidManifest } = require('expo/config-plugins');
const { mkdirSync, writeFileSync, existsSync } = require('fs');
const { join } = require('path');

/**
 * Plugin de Expo que inyecta un network_security_config.xml permisivo
 * para que la app pueda conectarse por HTTP (sin HTTPS) a cualquier IP
 * de la red local (192.168.x.x, 10.x.x.x, etc.).
 *
 * Esto es necesario porque React Native incluye un network_security_config
 * que solo permite cleartext a localhost/10.0.2.2, y ese archivo XML tiene
 * prioridad sobre android:usesCleartextTraffic="true" del manifest.
 */
const withNetworkSecurity = (config) => {
  return withAndroidManifest(config, async (config) => {
    const manifest = config.modResults;

    // 1. Apuntar el manifest al archivo de config de red personalizado
    const application = manifest.manifest.application?.[0];
    if (application) {
      application.$['android:networkSecurityConfig'] = '@xml/network_security_config';
      // Reforzar que usesCleartextTraffic esté en true también
      application.$['android:usesCleartextTraffic'] = 'true';
    }

    // 2. Crear el archivo network_security_config.xml en res/xml/
    const resXmlDir = join(
      config.modRequest.platformProjectRoot,
      'app', 'src', 'main', 'res', 'xml'
    );

    if (!existsSync(resXmlDir)) {
      mkdirSync(resXmlDir, { recursive: true });
    }

    const xmlContent = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <!-- Permitir tráfico HTTP sin cifrar (cleartext) a TODOS los dominios/IPs.
         Necesario para conectarse al servidor NextCall por IP de red local
         (ej: http://192.168.1.5:3000). -->
    <base-config cleartextTrafficPermitted="true">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>`;

    writeFileSync(join(resXmlDir, 'network_security_config.xml'), xmlContent, 'utf-8');

    return config;
  });
};

module.exports = withNetworkSecurity;
