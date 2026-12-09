using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Scriptor")]
[assembly: AssemblyProduct("Scriptor")]
[assembly: AssemblyCompany("Anima ex Machina")]
[assembly: AssemblyCopyright("Copyright © Anima ex Machina")]

internal static class Program
{
    private const int DefaultPort = 8765;
    private static readonly bool Russian = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ru";

    [STAThread]
    private static void Main(string[] args)
    {
        try
        {
            int port = DefaultPort;
            if (args.Length != 0 && (args.Length != 2 || args[0] != "--port" ||
                !int.TryParse(args[1], out port) || port < 1 || port > 65535))
                throw new ArgumentException("Usage: Scriptor.exe [--port 8765]");

            bool firstInstance;
            using (var instance = new Mutex(false, "Local\\ScriptorDesktop-" + port, out firstInstance))
            {
                if (!firstInstance)
                {
                    ShowError(Russian ? "Scriptor уже открыт." : "Scriptor is already open.");
                    return;
                }

                string directory = AppDomain.CurrentDomain.BaseDirectory;
                string data = File.Exists(Path.Combine(directory, "portable.ini"))
                    ? Path.Combine(directory, "Data")
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Scriptor");
                string profile = Path.Combine(data, port == DefaultPort ? "DesktopProfile" : "DesktopProfile-" + port);

                using (var payload = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("Scriptor.Payload")))
                {
                    ResolveEventHandler resolve = (sender, eventArgs) =>
                    {
                        var entry = payload.GetEntry("sdk/" + new AssemblyName(eventArgs.Name).Name + ".dll");
                        return entry == null ? null : Assembly.Load(ReadEntry(entry));
                    };
                    AppDomain.CurrentDomain.AssemblyResolve += resolve;
                    try { Run(payload, profile, port); }
                    finally { AppDomain.CurrentDomain.AssemblyResolve -= resolve; }
                }
            }
        }
        catch (Exception error) { ShowError(error.Message); }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    private static void Run(ZipArchive payload, string profile, int port)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
        using (var window = new Window(payload, profile, port))
        {
            window.Icon = icon;
            Application.Run(window);
        }
    }

    internal static byte[] ReadEntry(ZipArchiveEntry entry)
    {
        using (var stream = entry.Open())
        using (var buffer = new MemoryStream())
        {
            stream.CopyTo(buffer);
            return buffer.ToArray();
        }
    }

    internal static void ShowError(string message)
    {
        MessageBox.Show(message, "Scriptor", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    private sealed class Window : Form
    {
        private const string SupportUrl = "https://boosty.to/cybergamepire";
        private const string ContentPolicy = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'";
        private readonly ZipArchive payload;
        private readonly string profile;
        private readonly string origin;
        private readonly WebView2 browser;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr LoadLibraryEx(string path, IntPtr reserved, uint flags);

        internal Window(ZipArchive payload, string profile, int port)
        {
            this.payload = payload;
            this.profile = profile;
            origin = "http://127.0.0.1:" + port + "/";
            Text = "Scriptor";
            AutoScaleDimensions = new SizeF(96, 96);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(1260, 840);
            MinimumSize = new Size(640, 480);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(238, 240, 232);
            browser = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            Controls.Add(browser);
            Shown += OpenEditor;
        }

        private async void OpenEditor(object sender, EventArgs args)
        {
            try
            {
                var loader = payload.GetEntry("sdk/WebView2Loader.dll");
                string setupVersion = typeof(CoreWebView2Environment).Assembly.GetName().Version.ToString();
                string native = Path.Combine(profile, "Scriptor", setupVersion, Environment.Is64BitProcess ? "x64" : "x86");
                Directory.CreateDirectory(native);
                string loaderPath = Path.Combine(native, loader.Name);
                byte[] loaderBytes = ReadEntry(loader);
                if (!HashesEqual(loaderPath, loaderBytes))
                    File.WriteAllBytes(loaderPath, loaderBytes);
                const uint searchLoaderDirectoryAndSystem32 = 0x00000100 | 0x00000800;
                if (LoadLibraryEx(loaderPath, IntPtr.Zero, searchLoaderDirectoryAndSystem32) == IntPtr.Zero)
                    throw new Win32Exception(Marshal.GetLastWin32Error());

                var environment = await CoreWebView2Environment.CreateAsync(null, profile);
                if (IsDisposed) return;
                await browser.EnsureCoreWebView2Async(environment);
                if (IsDisposed) return;
                var view = browser.CoreWebView2;
                view.NewWindowRequested += (control, request) =>
                {
                    request.Handled = true;
                    OpenExternal(request.Uri);
                };
                view.NavigationStarting += (control, request) =>
                {
                    if (request.Uri.StartsWith(origin, StringComparison.Ordinal)) return;
                    request.Cancel = true;
                    OpenExternal(request.Uri);
                };
                view.AddWebResourceRequestedFilter("http://*", CoreWebView2WebResourceContext.All);
                view.AddWebResourceRequestedFilter("https://*", CoreWebView2WebResourceContext.All);
                view.WebResourceRequested += ServeAsset;
                view.NavigationCompleted += (control, result) =>
                {
                    if (result.IsSuccess) return;
                    ShowError(Russian ? "Не удалось открыть редактор Scriptor." : "Could not open the Scriptor editor.");
                    Close();
                };
                view.Navigate(origin);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                ShowError(Russian ? "Для запуска Scriptor установите Microsoft Edge WebView2 через установщик."
                    : "Run Scriptor Setup to install the Microsoft Edge WebView2 Runtime.");
                Close();
            }
            catch (Exception error)
            {
                if (IsDisposed) return;
                ShowError(error.Message);
                Close();
            }
        }

        private static void OpenExternal(string url)
        {
            if (url != SupportUrl) return;
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch (Exception error) { ShowError(error.Message); }
        }

        private static bool HashesEqual(string path, byte[] expectedBytes)
        {
            if (!File.Exists(path)) return false;
            using (var sha = SHA256.Create())
            using (var stream = File.OpenRead(path))
            {
                byte[] actual = sha.ComputeHash(stream);
                byte[] expected = sha.ComputeHash(expectedBytes);
                if (actual.Length != expected.Length) return false;
                for (int i = 0; i < actual.Length; i++)
                {
                    if (actual[i] != expected[i]) return false;
                }
                return true;
            }
        }

        private static string EscapeAttribute(string value)
        {
            if (string.IsNullOrEmpty(value)) return "";
            return value
                .Replace("&", "&amp;")
                .Replace("\"", "&quot;")
                .Replace("<", "&lt;")
                .Replace(">", "&gt;");
        }

        private void ServeAsset(object sender, CoreWebView2WebResourceRequestedEventArgs args)
        {
            // Keep the installed editor's origin and storage while serving files from the EXE.
            var request = args.Request;
            var environment = browser.CoreWebView2.Environment;
            string path = request.Uri.StartsWith(origin, StringComparison.Ordinal)
                ? new Uri(request.Uri).AbsolutePath.Substring(1) : null;
            if (path == "") path = "index.html";
            var entry = path == null || request.Method != "GET" ? null : payload.GetEntry("web/" + path);
            if (entry == null)
            {
                args.Response = environment.CreateWebResourceResponse(null, 404, "Not Found", "");
                return;
            }
            byte[] bytes = ReadEntry(entry);
            if (path == "index.html")
            {
                bytes = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(bytes).Replace(
                    "name=\"scriptor-system-languages\" content=\"\"",
                    "name=\"scriptor-system-languages\" content=\"" + EscapeAttribute(CultureInfo.CurrentUICulture.Name) + "\""));
            }
            args.Response = environment.CreateWebResourceResponse(new MemoryStream(bytes, false), 200, "OK",
                "Content-Type: " + ContentType(path) + "\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: " + ContentPolicy);
        }

        private static string ContentType(string path)
        {
            switch (Path.GetExtension(path))
            {
                case ".html": return "text/html; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".js": return "text/javascript; charset=utf-8";
                case ".ico": return "image/x-icon";
                default: return "text/plain; charset=utf-8";
            }
        }
    }
}
