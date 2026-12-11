// Only the public, name-constrained Forever CA is distributed. No private key.
import fs from 'node:fs';
import path from 'node:path';
import { X509Certificate } from 'node:crypto';
import { spawn } from 'node:child_process';
export const CA_SHA256 = 'E614B1BABF90E3F98A6499BE59058F16DC95D2DCC5439549BAD96B810E042434';
export const CA_THUMBPRINT = '0E0A32A47C6441CD17E1F9EC9D460FB31661DDF0';
const DER = Buffer.from("MIIEvDCCAySgAwIBAgIUSuDx42lgavvMYr5uHD8L7WJxEAEwDQYJKoZIhvcNAQELBQAwPjE8MDoGA1UEAwwzRm9yZXZlciBDcmV3IHByaXZhdGUgVExTIENBIChwbDMucGx1Z2dlZC5ob3N0IG9ubHkpMB4XDTI2MTIxMTE1MjgxM1oXDTM2MTIwODE1MjgxM1owPjE8MDoGA1UEAwwzRm9yZXZlciBDcmV3IHByaXZhdGUgVExTIENBIChwbDMucGx1Z2dlZC5ob3N0IG9ubHkpMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAtkqAgnBm2VNS91XKnldSRGWrcIpUQB5Bf0eB28WqZa5Ec9NoobRhTYsMLAToVAXswKbRqModIKaYsZRk4Wbp/e8naYwfR9IhVdWdTS2ArDEQd7nEecwp4qwbOO5O8oih2KeJjugOVAG9M4GNagIwWHk0uDtomAFA9LvXZv1zt+a+6u2zi6QmhJZFw9tfHWgplhdvD0kgU/xZ/Za6+CTZ/wlmMpXigEDN7KdRoLErow4pxDss5HwSKLPDB/CECouJaoSSy5tPbdHHQV+jpAQ07Pci1hLlRQshxRGplktJ+SAp9HQhBZsxIA7GlN7+UyxujOXHnlQRYY0QWxvEkLLFk6ODc8C9kfvP30sk9sxMvZJVve2i3uhEzPTHF8bRcKlhtotbnXaw4LfuNAPN2VIUMFPP+KrltuhWGuB2pXxHUqYZbTwAqiEIxnTdzk95VDFoD12el7QpawNsfM7IrM2F2Ib6pSPDT9LxaKqBK3Sgu71CaNPEX8PnoMKSsfDShhaHAgMBAAGjgbEwga4wEgYDVR0TAQH/BAgwBgEB/wIBADAOBgNVHQ8BAf8EBAMCAQYwEwYDVR0lBAwwCgYIKwYBBQUHAwEwHQYDVR0OBBYEFHzqyRo0zgc/9qX3oaR9xPPDigE6MFQGA1UdHgEB/wRKMEigFDASghBwbDMucGx1Z2dlZC5ob3N0oTAwCocIAAAAAAAAAAAwIocgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwDQYJKoZIhvcNAQELBQADggGBAD/9QwlwvAQoouUQESBMM80TX9NcbqVBwzToPd94/4sAImXKC6ydeC1yQnvkYI+BJFOTgLikQ2KlHRe3D5L7zFqmT0U8dWSGBrDh2T8zVgQ7BFBpALHcJxVS23Zaw3ws+GPQzim5X5FpLfTITnZsYE03B3ETlBblNp+Y9g92P+wmH9ptJEPg26PMbhoCAnP0zziKIwticgEZKS97/SaH5A54pySG6HE1fxcz8U4PoN7gc25mY9WngfBBZHOe7kBPM7yCSPlyew3hjQ3OxIb/r63/O1f5xUstjiTXIiYu/Ha3tzsUCLgpQ81Ps5YWb64zo/kM0aTStFNmC5tMr2d1VLhxbZM85wnVF5fHQYUkGA4kI8ydNAiUn6O+nTH9qpwAzWUUCBfa7fE6ig5zSoz5YewLZfKxUOWGPQqI97Auf9pLKubk0/SfIOgVlw+mpaW8kkRHGYvtJchNDGf2WGR7Un+Eel3/evnfytY5BUyjj3S2BDRSvth1viAoJ1q4gyw5bg==", 'base64');
export function publicCA() {
  const cert = new X509Certificate(DER);
  if (!cert.ca || cert.fingerprint256.replaceAll(':', '') !== CA_SHA256)
    throw new Error('Forever certificate fingerprint mismatch.');
  return cert.toString();
}
export function writePublicCA(dir) {
  const pem = publicCA();
  fs.mkdirSync(dir, {recursive: true});
  const cer = path.join(dir, 'Forever Crew TLS CA.cer');
  const ca = path.join(dir, 'realm-ca.pem');
  fs.writeFileSync(cer, DER);
  fs.writeFileSync(ca, pem);
  return {cer, ca};
}
// No force flags, elevation, machine-wide root import, or automated dialog clicks.
// Windows itself presents the trust confirmation on the first Play.
export const TRUST_SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  $file = $env:CREW_FOREVER_PUBLIC_CA
  $cert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($file)
  if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne '${CA_SHA256}' -or $cert.Thumbprint -ne '${CA_THUMBPRINT}') { throw 'Unexpected CA' }
  $store = 'Cert:\\CurrentUser\\Root\\' + $cert.Thumbprint
  if (!(Test-Path -LiteralPath $store)) {
    Import-Certificate -FilePath $file -CertStoreLocation 'Cert:\\CurrentUser\\Root' | Out-Null
  }
  if (!(Test-Path -LiteralPath $store)) { throw 'Certificate was not approved' }
  Write-Output 'FOREVER_CA_TRUSTED'
} catch { Write-Output 'FOREVER_CA_NOT_APPROVED'; exit 1 }
`;
export async function ensureWindowsTrust(dir, {run = runTrust, platform = process.platform} = {}) {
  if (platform !== 'win32') throw new Error('Forever currently requires Windows.');
  const {cer} = writePublicCA(dir);
  const result = await run(cer);
  if (result.code !== 0 || !result.output.includes('FOREVER_CA_TRUSTED'))
    throw new Error('Forever certificate not approved. Press Play and approve the Windows security warning to continue.');
}
function runTrust(cer) {
  return new Promise((resolve, reject) => {
    const exe = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const child = spawn(exe, ['-NoProfile', '-EncodedCommand', Buffer.from(TRUST_SCRIPT, 'utf16le').toString('base64')], {
      windowsHide: true, env: {...process.env, CREW_FOREVER_PUBLIC_CA: cer}, stdio: ['ignore','pipe','pipe'],
    });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Windows certificate approval timed out. Press Play to retry.')); }, 300000);
    child.stdout.on('data', chunk => { output = (output + chunk).slice(-4096); });
    child.stderr.resume();
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => { clearTimeout(timer); resolve({code, output}); });
  });
}
