using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("简聊桌面版")]
[assembly: System.Reflection.AssemblyProduct("Jianliao Desktop")]
[assembly: System.Reflection.AssemblyVersion("1.3.0.0")]

namespace JianliaoDesktop
{
    internal sealed class ChatWindow : Form
    {
        private const string Home = "https://jianliao-dev.github.io/jianliao-web/";
        private readonly WebView2 view = new WebView2();
        private readonly Button retry = new Button();

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new ChatWindow());
        }

        public ChatWindow()
        {
            Text = "简聊";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            StartPosition = FormStartPosition.CenterScreen;
            Width = 1180;
            Height = 810;
            MinimumSize = new Size(800, 580);
            BackColor = Color.FromArgb(243, 243, 238);
            view.Dock = DockStyle.Fill;
            Controls.Add(view);
            retry.AutoSize = true;
            retry.Padding = new Padding(15);
            retry.Visible = false;
            retry.Click += delegate { retry.Visible = false; view.CoreWebView2.Navigate(Home); };
            Controls.Add(retry);
            Shown += Initialize;
        }

        private static bool IsHome(string value)
        {
            Uri uri;
            return Uri.TryCreate(value, UriKind.Absolute, out uri) &&
                uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort &&
                uri.Host == "jianliao-dev.github.io" && uri.AbsolutePath == "/jianliao-web/";
        }

        private async void Initialize(object sender, EventArgs e)
        {
            try
            {
                string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "JianliaoDesktop", "WebView2");
                var environment = await CoreWebView2Environment.CreateAsync(null, folder);
                if (IsDisposed) return;
                await view.EnsureCoreWebView2Async(environment);
                if (IsDisposed) return;
                var core = view.CoreWebView2;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = false;
                core.Settings.IsPasswordAutosaveEnabled = false;
                core.Settings.IsGeneralAutofillEnabled = false;
                core.NavigationStarting += (s, args) => { args.Cancel = !IsHome(args.Uri); };
                core.NewWindowRequested += (s, args) =>
                {
                    Uri external;
                    args.Handled = !args.IsUserInitiated || !Uri.TryCreate(args.Uri, UriKind.Absolute, out external) ||
                        external.Scheme != Uri.UriSchemeHttps || !String.IsNullOrEmpty(external.UserInfo);
                };
                core.NavigationCompleted += (s, args) =>
                {
                    if (args.IsSuccess || args.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
                    retry.Text = "无法载入简聊，点击重新连接";
                    retry.Visible = true;
                    retry.Location = new Point((ClientSize.Width - retry.Width) / 2, (ClientSize.Height - retry.Height) / 2);
                    retry.Anchor = AnchorStyles.None;
                    retry.BringToFront();
                };
                core.Navigate(Home);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                MessageBox.Show(this, "请先安装 Microsoft Edge WebView2 运行时，再打开简聊。", Text);
                Close();
            }
            catch (Exception ex)
            {
                if (IsDisposed) return;
                MessageBox.Show(this, "桌面版启动失败，请检查解压目录和 WebView2 运行时。\n" + ex.Message, Text);
                Close();
            }
        }
    }
}
