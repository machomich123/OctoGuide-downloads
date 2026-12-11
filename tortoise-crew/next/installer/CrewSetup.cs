using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Tortoise Crew Setup")]
[assembly: AssemblyProduct("Tortoise Crew Launcher")]
[assembly: AssemblyVersion("1.0.1.0")]

namespace TortoiseCrew
{
    internal static class CrewSetup
    {
        private const string RuntimeVersion = "v26.13.1";
        private const string RuntimeArchive = "node-v26.13.1-win-x64.zip";
        private const string RuntimeArchiveSha256 = "E2EDDA75BFB089654705CF65A13B58933BFD5F57148E8EBDA916F58A2474F1F7";
        private const string RuntimeExeSha256 = "F5109DC868EC38703AD8F305E0ACEECE717CB60D4889873F434017AF4E96CCCB";

        [STAThread]
        private static int Main(string[] args)
        {
            if (args.Length == 1 && args[0] == "--self-test")
            {
                using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("CrewInstaller"))
                    return stream != null && stream.Length > 1000 ? 0 : 1;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (Process.GetProcessesByName("WoW").Length != 0 ||
                Process.GetProcessesByName("TortoiseCrewLauncher").Length != 0)
            {
                MessageBox.Show("Close WoW and the old launcher, then run this installer again.",
                    "Tortoise Crew Setup", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return 1;
            }
            var form = new Form { Text = "Tortoise Crew Setup", Width = 490, Height = 180,
                StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false, MinimizeBox = false, ControlBox = false };
            var label = new Label { Left = 20, Top = 20, Width = 440, Height = 45,
                Text = "Downloading the latest Tortoise Crew Launcher and finding your existing game..." };
            var progress = new ProgressBar { Left = 20, Top = 78, Width = 430,
                Style = ProgressBarStyle.Marquee, MarqueeAnimationSpeed = 30 };
            form.Controls.Add(label); form.Controls.Add(progress);
            int result = 1;
            form.Shown += async (sender, e) =>
            {
                try
                {
                    string output = await Task.Run(() => Install());
                    result = 0;
                    MessageBox.Show(form, output, "Installation complete", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                catch (Exception error)
                {
                    string log = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "TortoiseCrewNext", "setup-diagnostics.log");
                    try { Directory.CreateDirectory(Path.GetDirectoryName(log)); File.AppendAllText(log,
                        DateTime.UtcNow.ToString("o") + "\r\n" + error.ToString() + "\r\n"); } catch { }
                    ShowFailure(form, error.Message + "\r\n\r\nDiagnostic log: " + log);
                }
                finally { form.Close(); }
            };
            Application.Run(form);
            return result;
        }

        private static void ShowFailure(Form owner, string details)
        {
            using (var dialog = new Form { Text = "Tortoise Crew Setup - installation error",
                Width = 690, Height = 420, StartPosition = FormStartPosition.CenterParent })
            {
                var box = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Both,
                    Dock = DockStyle.Fill, WordWrap = true, Text = details };
                var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 45 };
                var copy = new Button { Text = "Copy error details", AutoSize = true };
                var close = new Button { Text = "Close", AutoSize = true };
                copy.Click += (s,e) => { try { Clipboard.SetText(details); copy.Text = "Copied"; } catch { box.SelectAll(); box.Focus(); } };
                close.Click += (s,e) => dialog.Close();
                buttons.Controls.Add(copy); buttons.Controls.Add(close);
                dialog.Controls.Add(box); dialog.Controls.Add(buttons);
                dialog.ShowDialog(owner);
            }
        }

        private static string Install()
        {
            string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TortoiseCrewNext");
            Directory.CreateDirectory(root);
            string installer = Path.Combine(root, "setup-" + Guid.NewGuid().ToString("N") + ".mjs");
            try
            {
                string node = SelectNodeRuntime(root);
                using (var from = Assembly.GetExecutingAssembly().GetManifestResourceStream("CrewInstaller"))
                using (var to = File.Create(installer)) from.CopyTo(to);
                using (var process = Process.Start(new ProcessStartInfo(node, "\"" + installer + "\"")
                {
                    UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = root,
                    RedirectStandardOutput = true, RedirectStandardError = true
                }))
                {
                    if (process == null) throw new IOException("Could not start the installer.");
                    var stdout = process.StandardOutput.ReadToEndAsync();
                    var stderr = process.StandardError.ReadToEndAsync();
                    if (!process.WaitForExit(180000)) throw new IOException("Installation did not finish within the setup timeout. Check setup-startup.log before retrying.");
                    string output = stdout.GetAwaiter().GetResult();
                    string errors = stderr.GetAwaiter().GetResult();
                    File.WriteAllText(Path.Combine(root, "setup-diagnostics.log"), output + "\r\n" + errors);
                    if (process.ExitCode != 0) throw new IOException("Setup exit code: " + process.ExitCode + "\r\n" + output + "\r\n" + errors);
                    return output + "\nUse the Tortoise Crew Launcher desktop shortcut from now on. Your existing game files are unchanged.";
                }
            }
            finally { try { File.Delete(installer); } catch (IOException) { } }
        }

        private static string HashOf(string file)
        {
            using (var sha = SHA256.Create())
            using (var input = File.OpenRead(file))
                return BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "");
        }

        private static bool TrustedRuntime(string executable)
        {
            try
            {
                if (!File.Exists(executable)) return false;
                ReleaseTrust.RequireTrusted(executable);
                using (var cert = new X509Certificate2(X509Certificate.CreateFromSignedFile(executable)))
                    if (cert.Subject.IndexOf("OpenJS Foundation", StringComparison.OrdinalIgnoreCase) < 0 &&
                        cert.Subject.IndexOf("Node.js Foundation", StringComparison.OrdinalIgnoreCase) < 0) return false;
                using (var p = Process.Start(new ProcessStartInfo(executable, "--version") {
                    UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true
                }))
                {
                    if (!p.WaitForExit(5000)) { p.Kill(); return false; }
                    return p.ExitCode == 0 && p.StandardOutput.ReadToEnd().Trim().StartsWith("v26.", StringComparison.Ordinal);
                }
            }
            catch { return false; }
        }

        private static string SelectNodeRuntime(string root)
        {
            string installed = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
            if (TrustedRuntime(installed)) return installed;
            string runtimeDir = Path.Combine(root, "runtime");
            string runtime = Path.Combine(runtimeDir, "node.exe");
            if (TrustedRuntime(runtime)) return runtime;
            Directory.CreateDirectory(runtimeDir);
            string archive = Path.Combine(root, "node-" + Guid.NewGuid().ToString("N") + ".zip");
            string staged = Path.Combine(runtimeDir, "node-" + Guid.NewGuid().ToString("N") + ".exe");
            try
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                var request = (HttpWebRequest)WebRequest.Create("https://nodejs.org/dist/" + RuntimeVersion + "/" + RuntimeArchive);
                request.Timeout = 35000; request.ReadWriteTimeout = 35000;
                using (var response = request.GetResponse())
                using (var from = response.GetResponseStream())
                using (var to = File.Create(archive))
                {
                    byte[] buffer = new byte[65536]; long total = 0; int n;
                    while ((n = from.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        total += n;
                        if (total > 75 * 1024 * 1024) throw new InvalidDataException("Unexpected runtime size.");
                        to.Write(buffer, 0, n);
                    }
                }
                if (HashOf(archive) != RuntimeArchiveSha256) throw new InvalidDataException("Official runtime checksum mismatch.");
                using (var zip = ZipFile.OpenRead(archive))
                {
                    var entry = zip.GetEntry("node-v26.13.1-win-x64/node.exe");
                    if (entry == null) throw new InvalidDataException("Official runtime missing.");
                    entry.ExtractToFile(staged, false);
                }
                if (HashOf(staged) != RuntimeExeSha256 || !TrustedRuntime(staged))
                    throw new InvalidDataException("Official runtime signature or checksum invalid.");
                File.Copy(staged, runtime, true);
                return runtime;
            }
            finally
            {
                if (File.Exists(archive)) File.Delete(archive);
                if (File.Exists(staged)) File.Delete(staged);
            }
        }
    }
}
