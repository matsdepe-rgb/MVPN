import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Generates the standalone native Windows 11 desktop application: MVPN.exe
 * Compiled on-device using Windows 11's built-in .NET Framework 4.x csc.exe with
 * the user's attached MVPN shield logo embedded as the EXE, taskbar, shortcut, and top-bar icon.
 *
 * Fixes:
 *   - One-time admin setup during install (OpenVPNServiceInteractive + OpenVPN Administrators)
 *     so connecting/disconnecting never asks for a UAC prompt again
 *   - Real OpenVPN handshake & log verification (no premature "Connected" state)
 *   - Full-tunnel IPv4 routing (redirect-gateway def1 bypass-dhcp) + IPv6 leak block (block-ipv6)
 *   - Windows 11 WinTUN/TAP routing reliability (removed broken route-method exe & register-dns)
 *   - SoftEther MTU clamping (tun-mtu 1500 + mssfix 1360) so HTTPS websites do not time out
 *   - Keep relay-pushed tunnel DNS + append 1.1.1.1 / 8.8.8.8 fallback (no forced DNS strip)
 *   - OpenVPN 2.6 legacy VPN Gate compatibility (data-ciphers + tls-cipher DEFAULT:@SECLEVEL=0)
 *   - Raw public IPv4 remote rewriting (never blocked hostnames/URLs)
 *   - Live country search bar + shortened country names (Russia, Iran, South Korea, etc.)
 *   - Multi-endpoint IPv4 exit verification with honest "IP unchanged" / "No web reply" warning
 */

export function buildGateShiftCSharpSource(): string {
  return `using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("MVPN")]
[assembly: AssemblyDescription("MVPN")]
[assembly: AssemblyProduct("MVPN")]
[assembly: AssemblyCompany("MVPN")]
[assembly: AssemblyVersion("1.5.0.0")]

namespace MVPN
{
    public class VpnRelay
    {
        public string HostName;
        public string IP;
        public string CountryLong;
        public string CountryRaw;
        public string CountryShort;
        public double SpeedMbps;
        public int ReportedPing;
        public int MeasuredPing = -1;
        public string Protocol = "tcp";
        public int Port = 443;
        public string OvpnConfig;
        public int Sessions;
        public bool VerifiedBackup = false;
        public string BackupConfigPath = "";

        public int EffectivePing
        {
            get { return MeasuredPing > 0 ? MeasuredPing : (ReportedPing > 0 ? ReportedPing : 9999); }
        }
    }

    public class MainForm : Form
    {
        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern int SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);

        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HT_CAPTION = 0x2;

        private static readonly Color TitleBarBg = Color.FromArgb(0, 56, 67);
        private static readonly Color BgTeal = Color.FromArgb(0, 74, 88);
        private static readonly Color BgTealGlow = Color.FromArgb(14, 96, 112);
        private static readonly Color SearchBg = Color.FromArgb(0, 56, 68);
        private static readonly Color FrameBorder = Color.FromArgb(62, 138, 152);
        private static readonly Color DividerTeal = Color.FromArgb(68, 148, 162);
        private static readonly Color CardTeal = Color.FromArgb(59, 129, 143);
        private static readonly Color CardHoverTeal = Color.FromArgb(72, 146, 160);
        private static readonly Color CardActiveTeal = Color.FromArgb(78, 162, 174);
        private static readonly Color PowerDark = Color.FromArgb(2, 66, 78);
        private static readonly Color ShieldTeal = Color.FromArgb(78, 158, 172);
        private static readonly Color ShieldVerified = Color.FromArgb(132, 232, 184);
        private static readonly Color TextWhite = Color.FromArgb(255, 255, 255);
        private static readonly Color TextSoft = Color.FromArgb(210, 234, 240);
        private static readonly Color FastMint = Color.FromArgb(182, 244, 198);
        private static readonly Color SlowAmber = Color.FromArgb(255, 224, 148);
        private static readonly Color CloseHover = Color.FromArgb(212, 74, 92);

        private static readonly HashSet<string> BlockedDirectives = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "up", "down", "route-up", "route-pre-down", "ipchange",
            "client-connect", "client-disconnect", "plugin", "script-security",
            "tls-verify", "auth-user-pass-verify", "learn-address", "setenv",
            "setenv-safe", "management", "log", "log-append", "writepid",
            "daemon", "chroot", "user", "group", "cd", "config",
            "block-outside-dns", "register-dns", "block-ipv6"
        };

        private static readonly Dictionary<string, string> ShortNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { "RU", "Russia" },
            { "IR", "Iran" },
            { "KR", "South Korea" },
            { "KP", "North Korea" },
            { "US", "United States" },
            { "GB", "United Kingdom" },
            { "TW", "Taiwan" },
            { "VN", "Vietnam" },
            { "MD", "Moldova" },
            { "CZ", "Czechia" },
            { "SY", "Syria" },
            { "VE", "Venezuela" },
            { "BO", "Bolivia" },
            { "TZ", "Tanzania" },
            { "LA", "Laos" },
            { "MK", "North Macedonia" },
            { "BN", "Brunei" },
            { "TR", "Turkey" },
            { "HK", "Hong Kong" },
            { "MO", "Macau" },
            { "PS", "Palestine" },
            { "CD", "DR Congo" },
            { "CG", "Congo" },
            { "CI", "Ivory Coast" },
            { "AE", "UAE" },
            { "BA", "Bosnia" }
        };

        private List<VpnRelay> allRelays = new List<VpnRelay>();
        private List<VpnRelay> visibleRelays = new List<VpnRelay>();
        private VpnRelay connectedRelay = null;
        private VpnRelay connectingRelay = null;
        private bool ipVerified = false;
        private bool ipUnchangedWarning = false;
        private bool ipCheckTimedOut = false;
        private bool usedInteractiveService = false;
        private string verifiedExitIp = "";
        private string originalPublicIp = "";
        private CancellationTokenSource connectCts = null;
        private Process openVpnProcess = null;
        private string logPath = "";
        private string activeLogPath = "";
        private long initialLogOffset = 0;
        private string pidPath = "";
        private string statusHint = "Fetching VPN Gate relays...";
        private string activeFilter = "all"; // "all" | "fast" | "tcp" | "udp"
        private int hoveredFilterIndex = -1;
        private bool hasErrorLog = false;
        private Rectangle viewLogBtnRect = Rectangle.Empty;
        private bool isBusy = false;
        private int hoveredIndex = -1;
        private int hoveredTopBtn = -1; // 0=refresh, 1=min, 2=close

        private Image logoImage = null;
        private Panel titleBarPanel;
        private Panel headerPanel;
        private Panel searchPanel;
        private TextBox searchBox;
        private Panel listPanel;
        private Panel scrollPanel;
        private int scrollOffset = 0;
        private bool scrollHover = false;
        private bool scrollDragging = false;
        private int dragStartY = 0;
        private int dragStartOffset = 0;
        private const int TitleBarHeight = 40;
        private const int HeaderHeight = 152;
        private const int SearchHeight = 88;
        private const int CardHeight = 86;
        private const int CardGap = 13;
        private const string GuiProfileName = "mvpn-active";
        private const string PrimaryCsvUrl = "https://www.vpngate.net/api/iphone/";
        private const string BackupCsvUrl = "https://raw.githubusercontent.com/GeorgeXie2333/vpngate-list-mirror/main/data/vpngate.csv";
        private const string BackupPoolBaseUrl = "https://cdn.jsdelivr.net/gh/GeorgeXie2333/vpngate-list-mirror@latest/";
        private const string BackupPoolUrl = "https://cdn.jsdelivr.net/gh/GeorgeXie2333/vpngate-list-mirror@latest/pool/servers.json";
        private static readonly Regex BackupConfigPathRegex = new Regex(@"^pool/configs/[a-f0-9]{64}\\.json$");

        private readonly string appDir;
        private readonly string profileDir;
        private readonly string flagsDir;
        private readonly string guiConfigDir;
        private readonly string guiLogDir;
        private Dictionary<string, Image> flagCache = new Dictionary<string, Image>(StringComparer.OrdinalIgnoreCase);
        private HashSet<string> flagPending = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private object flagLock = new object();
        private static readonly Regex IsoCodeRegex = new Regex(@"^[A-Z]{2}$");

        public MainForm()
        {
            appDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MVPN");
            profileDir = Path.Combine(appDir, "profiles");
            flagsDir = Path.Combine(appDir, "flags");
            Directory.CreateDirectory(profileDir);
            try { Directory.CreateDirectory(flagsDir); } catch { }
            string userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            guiConfigDir = Path.Combine(userProfile, "OpenVPN", "config");
            guiLogDir = Path.Combine(userProfile, "OpenVPN", "log");
            try { Directory.CreateDirectory(guiConfigDir); } catch { }
            try { Directory.CreateDirectory(guiLogDir); } catch { }
            logPath = Path.Combine(appDir, "openvpn.log");
            activeLogPath = logPath;
            pidPath = Path.Combine(appDir, "openvpn.pid");

            Text = "MVPN";
            FormBorderStyle = FormBorderStyle.None;
            ClientSize = new Size(500, 706);
            MinimumSize = new Size(456, 540);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = BgTeal;
            DoubleBuffered = true;
            Font = new Font("Segoe UI", 10F, FontStyle.Regular);
            Padding = new Padding(1);

            LoadBrandAssets();

            try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls; } catch { }

            // Custom frameless top bar with MVPN logo + Refresh / Minimize / Close
            titleBarPanel = new DoubleBufferedPanel();
            titleBarPanel.Dock = DockStyle.Top;
            titleBarPanel.Height = TitleBarHeight;
            titleBarPanel.BackColor = TitleBarBg;
            titleBarPanel.Paint += TitleBarPanel_Paint;
            titleBarPanel.MouseDown += TitleBarPanel_MouseDown;
            titleBarPanel.MouseMove += TitleBarPanel_MouseMove;
            titleBarPanel.MouseLeave += delegate { hoveredTopBtn = -1; titleBarPanel.Invalidate(); };

            headerPanel = new DoubleBufferedPanel();
            headerPanel.Dock = DockStyle.Top;
            headerPanel.Height = HeaderHeight;
            headerPanel.BackColor = BgTeal;
            headerPanel.Paint += HeaderPanel_Paint;
            headerPanel.MouseClick += HeaderPanel_MouseClick;

            // Always-accessible live country & IP search bar + quick filters
            searchPanel = new DoubleBufferedPanel();
            searchPanel.Dock = DockStyle.Top;
            searchPanel.Height = SearchHeight;
            searchPanel.BackColor = BgTeal;
            searchPanel.Paint += SearchPanel_Paint;
            searchPanel.MouseMove += SearchPanel_MouseMove;
            searchPanel.MouseLeave += delegate { hoveredFilterIndex = -1; searchPanel.Cursor = Cursors.Default; searchPanel.Invalidate(); };
            searchPanel.MouseClick += SearchPanel_MouseClick;

            searchBox = new TextBox();
            searchBox.BorderStyle = BorderStyle.None;
            searchBox.BackColor = SearchBg;
            searchBox.ForeColor = TextWhite;
            searchBox.Font = new Font("Segoe UI", 10.5F, FontStyle.Regular);
            searchBox.Location = new Point(48, 17);
            searchBox.Width = searchPanel.Width - 76;
            searchBox.Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right;
            searchBox.TextChanged += delegate { ApplyFilter(); };
            searchPanel.Controls.Add(searchBox);

            Panel bodyContainer = new Panel();
            bodyContainer.Dock = DockStyle.Fill;
            bodyContainer.BackColor = BgTeal;

            scrollPanel = new DoubleBufferedPanel();
            scrollPanel.Dock = DockStyle.Right;
            scrollPanel.Width = 22;
            scrollPanel.BackColor = BgTeal;
            scrollPanel.Paint += ScrollPanel_Paint;
            scrollPanel.MouseDown += ScrollPanel_MouseDown;
            scrollPanel.MouseMove += ScrollPanel_MouseMove;
            scrollPanel.MouseUp += delegate { scrollDragging = false; scrollPanel.Invalidate(); };
            scrollPanel.MouseLeave += delegate { scrollHover = false; if (!scrollDragging) scrollPanel.Cursor = Cursors.Default; scrollPanel.Invalidate(); };
            scrollPanel.MouseWheel += ListPanel_MouseWheel;

            listPanel = new DoubleBufferedPanel();
            listPanel.Dock = DockStyle.Fill;
            listPanel.BackColor = BgTeal;
            listPanel.Paint += ListPanel_Paint;
            listPanel.MouseMove += ListPanel_MouseMove;
            listPanel.MouseLeave += delegate { hoveredIndex = -1; listPanel.Invalidate(); };
            listPanel.MouseClick += ListPanel_MouseClick;
            listPanel.MouseWheel += ListPanel_MouseWheel;
            listPanel.Resize += delegate { UpdateScrollBar(); listPanel.Invalidate(); };

            bodyContainer.Controls.Add(listPanel);
            bodyContainer.Controls.Add(scrollPanel);

            Controls.Add(bodyContainer);
            Controls.Add(searchPanel);
            Controls.Add(headerPanel);
            Controls.Add(titleBarPanel);

            HandleCreated += delegate { TryApplyWin11Rounding(); };
            Shown += async delegate { await LoadAndPingAsync(); };
            FormClosing += delegate { DisconnectCurrent(); };
        }

        private void LoadBrandAssets()
        {
            try
            {
                string pngPath = Path.Combine(appDir, "mvpn-logo.png");
                if (File.Exists(pngPath))
                {
                    using (FileStream fs = new FileStream(pngPath, FileMode.Open, FileAccess.Read))
                    {
                        logoImage = Image.FromStream(fs);
                    }
                }
                string icoPath = Path.Combine(appDir, "mvpn.ico");
                if (File.Exists(icoPath))
                {
                    Icon = new Icon(icoPath);
                }
            }
            catch { }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            using (Pen borderPen = new Pen(FrameBorder, 1F))
            {
                e.Graphics.DrawRectangle(borderPen, 0, 0, Width - 1, Height - 1);
            }
        }

        private void TryApplyWin11Rounding()
        {
            try
            {
                int roundPref = 2; // DWMWCP_ROUND
                DwmSetWindowAttribute(Handle, 33, ref roundPref, sizeof(int));
            }
            catch { }
        }

        private Rectangle GetFilterRect(int idx)
        {
            int padX = 18;
            int gap = 7;
            int totalW = Math.Max(220, searchPanel.Width - padX * 2);
            int w = (totalW - gap * 3) / 4;
            int x = padX + idx * (w + gap);
            return new Rectangle(x, 52, w, 26);
        }

        private string GetFilterKey(int idx)
        {
            if (idx == 1) return "fast";
            if (idx == 2) return "tcp";
            if (idx == 3) return "udp";
            return "all";
        }

        private void SearchPanel_MouseMove(object sender, MouseEventArgs e)
        {
            int found = -1;
            for (int i = 0; i < 4; i++)
            {
                if (GetFilterRect(i).Contains(e.Location)) { found = i; break; }
            }
            if (found != hoveredFilterIndex)
            {
                hoveredFilterIndex = found;
                searchPanel.Cursor = found >= 0 ? Cursors.Hand : Cursors.Default;
                searchPanel.Invalidate();
            }
        }

        private void SearchPanel_MouseClick(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            for (int i = 0; i < 4; i++)
            {
                if (GetFilterRect(i).Contains(e.Location))
                {
                    string next = GetFilterKey(i);
                    if (next != activeFilter)
                    {
                        activeFilter = next;
                        ApplyFilter();
                    }
                    return;
                }
            }
        }

        private void SearchPanel_Paint(object sender, PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            Rectangle box = new Rectangle(18, 9, searchPanel.Width - 36, 36);
            using (GraphicsPath path = RoundedRect(box, 10))
            using (SolidBrush bg = new SolidBrush(SearchBg))
            using (Pen border = new Pen(Color.FromArgb(72, 152, 168), 1F))
            {
                g.FillPath(bg, path);
                g.DrawPath(border, path);
            }

            // Crisp search magnifier glyph
            using (Pen mp = new Pen(Color.FromArgb(164, 214, 224), 1.7F))
            {
                g.DrawEllipse(mp, 30, 20, 11, 11);
                g.DrawLine(mp, 39, 29, 43, 33);
            }

            if (string.IsNullOrEmpty(searchBox.Text) && !searchBox.Focused)
            {
                using (Font pf = new Font("Segoe UI", 9.8F, FontStyle.Regular))
                using (SolidBrush pb = new SolidBrush(Color.FromArgb(148, 198, 208)))
                {
                    g.DrawString("Search countries (Japan, Russia, Iran...)", pf, pb, 48F, 17F);
                }
            }

            // Quick filter buttons: All | <120ms | TCP | UDP
            int allCount = allRelays.Count;
            int fastCount = 0;
            int tcpCount = 0;
            int udpCount = 0;
            for (int k = 0; k < allCount; k++)
            {
                VpnRelay rr = allRelays[k];
                if (rr.EffectivePing < 120) fastCount++;
                if (rr.Protocol == "tcp") tcpCount++;
                else if (rr.Protocol == "udp") udpCount++;
            }

            string[] labels = allCount > 0
                ? new string[] { "All (" + allCount + ")", "<120ms (" + fastCount + ")", "TCP (" + tcpCount + ")", "UDP (" + udpCount + ")" }
                : new string[] { "All", "<120ms", "TCP", "UDP" };

            using (Font tabFont = new Font("Segoe UI Semibold", 8.2F, FontStyle.Regular))
            {
                StringFormat sf = new StringFormat();
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                sf.FormatFlags = StringFormatFlags.NoWrap;
                sf.Trimming = StringTrimming.EllipsisCharacter;
                for (int i = 0; i < 4; i++)
                {
                    Rectangle tr = GetFilterRect(i);
                    bool selected = activeFilter == GetFilterKey(i);
                    bool hovered = hoveredFilterIndex == i;
                    Color fill = selected
                        ? Color.FromArgb(132, 214, 226)
                        : (hovered ? Color.FromArgb(24, 104, 118) : SearchBg);
                    Color stroke = selected
                        ? Color.FromArgb(164, 232, 240)
                        : Color.FromArgb(66, 144, 158);
                    Color txt = selected ? Color.FromArgb(0, 52, 62) : TextSoft;

                    using (GraphicsPath tp = RoundedRect(tr, 8))
                    using (SolidBrush fb = new SolidBrush(fill))
                    using (Pen sp = new Pen(stroke, 1F))
                    using (SolidBrush tb = new SolidBrush(txt))
                    {
                        g.FillPath(fb, tp);
                        g.DrawPath(sp, tp);
                        g.DrawString(labels[i], tabFont, tb, tr, sf);
                    }
                }
            }
        }

        private void ApplyFilter()
        {
            string q = (searchBox.Text ?? "").Trim().ToLowerInvariant();
            visibleRelays = allRelays.Where(delegate(VpnRelay r)
            {
                if (activeFilter == "tcp" && r.Protocol != "tcp") return false;
                if (activeFilter == "udp" && r.Protocol != "udp") return false;
                if (activeFilter == "fast" && r.EffectivePing >= 120) return false;
                if (!string.IsNullOrEmpty(q))
                {
                    string hay = (r.CountryLong + " " + r.CountryRaw + " " + r.CountryShort + " " + r.IP + " " + r.HostName + " " + r.Protocol).ToLowerInvariant();
                    if (!hay.Contains(q)) return false;
                }
                return true;
            }).ToList();
            scrollOffset = 0;
            UpdateScrollBar();
            searchPanel.Invalidate();
            listPanel.Invalidate();
        }

        private Rectangle GetTopBtnRect(int idx)
        {
            int btnW = 42;
            int rightEdge = titleBarPanel.Width;
            if (idx == 2) return new Rectangle(rightEdge - btnW, 0, btnW, TitleBarHeight);
            if (idx == 1) return new Rectangle(rightEdge - btnW * 2, 0, btnW, TitleBarHeight);
            return new Rectangle(rightEdge - btnW * 3, 0, btnW, TitleBarHeight);
        }

        private void TitleBarPanel_MouseMove(object sender, MouseEventArgs e)
        {
            int found = -1;
            for (int i = 0; i < 3; i++)
            {
                if (GetTopBtnRect(i).Contains(e.Location)) { found = i; break; }
            }
            if (found != hoveredTopBtn)
            {
                hoveredTopBtn = found;
                titleBarPanel.Cursor = found >= 0 ? Cursors.Hand : Cursors.Default;
                titleBarPanel.Invalidate();
            }
        }

        private async void TitleBarPanel_MouseDown(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            for (int i = 0; i < 3; i++)
            {
                if (GetTopBtnRect(i).Contains(e.Location))
                {
                    if (i == 0) { await LoadAndPingAsync(); }
                    else if (i == 1) { WindowState = FormWindowState.Minimized; }
                    else if (i == 2) { Close(); }
                    return;
                }
            }
            ReleaseCapture();
            SendMessage(Handle, WM_NCLBUTTONDOWN, HT_CAPTION, 0);
        }

        private void TitleBarPanel_Paint(object sender, PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

            Rectangle logoRect = new Rectangle(12, 9, 22, 22);
            if (logoImage != null)
            {
                using (GraphicsPath clip = RoundedRect(logoRect, 5))
                {
                    Region prev = g.Clip;
                    g.SetClip(clip, CombineMode.Intersect);
                    g.DrawImage(logoImage, logoRect);
                    g.Clip = prev;
                }
            }
            else
            {
                using (Pen ep = new Pen(Color.FromArgb(132, 214, 228), 2F))
                {
                    g.DrawEllipse(ep, logoRect);
                }
            }

            using (Font brandFont = new Font("Segoe UI Semibold", 10F, FontStyle.Regular))
            using (SolidBrush wb = new SolidBrush(TextWhite))
            {
                g.DrawString("MVPN", brandFont, wb, 42F, 10F);
            }

            for (int i = 0; i < 3; i++)
            {
                Rectangle r = GetTopBtnRect(i);
                if (hoveredTopBtn == i)
                {
                    Color hColor = i == 2 ? CloseHover : Color.FromArgb(24, 96, 110);
                    using (SolidBrush hb = new SolidBrush(hColor))
                    {
                        g.FillRectangle(hb, r);
                    }
                }
                int cx = r.X + r.Width / 2;
                int cy = r.Y + r.Height / 2;
                using (Pen p = new Pen(hoveredTopBtn == i ? Color.White : TextSoft, 1.5F))
                {
                    p.StartCap = LineCap.Round;
                    p.EndCap = LineCap.Round;
                    if (i == 0)
                    {
                        Rectangle arc = new Rectangle(cx - 6, cy - 6, 12, 12);
                        g.DrawArc(p, arc, -35, 290);
                        g.DrawLine(p, cx + 4, cy - 6, cx + 5, cy - 2);
                        g.DrawLine(p, cx + 5, cy - 2, cx + 1, cy - 2);
                    }
                    else if (i == 1)
                    {
                        g.DrawLine(p, cx - 5, cy + 1, cx + 5, cy + 1);
                    }
                    else if (i == 2)
                    {
                        g.DrawLine(p, cx - 5, cy - 5, cx + 5, cy + 5);
                        g.DrawLine(p, cx + 5, cy - 5, cx - 5, cy + 5);
                    }
                }
            }

            using (Pen sep = new Pen(Color.FromArgb(40, 114, 128), 1F))
            {
                g.DrawLine(sep, 0, titleBarPanel.Height - 1, titleBarPanel.Width, titleBarPanel.Height - 1);
            }
        }

        private int GetContentHeight()
        {
            return visibleRelays.Count * (CardHeight + CardGap) + 20;
        }

        private int GetMaxScroll()
        {
            return Math.Max(0, GetContentHeight() - listPanel.Height);
        }

        private Rectangle GetScrollTrackRect()
        {
            int trackH = Math.Max(40, scrollPanel.Height - 20);
            return new Rectangle(4, 6, 10, trackH);
        }

        private Rectangle GetScrollThumbRect()
        {
            Rectangle track = GetScrollTrackRect();
            int contentH = GetContentHeight();
            int maxScroll = GetMaxScroll();
            if (maxScroll <= 0 || contentH <= 0) return Rectangle.Empty;

            int innerTop = track.Y + 14;
            int innerH = Math.Max(24, track.Height - 28);
            int thumbH = Math.Max(34, (int)Math.Round(innerH * ((double)listPanel.Height / contentH)));
            thumbH = Math.Min(innerH, thumbH);
            int usable = Math.Max(0, innerH - thumbH);
            int thumbY = innerTop + (int)Math.Round(usable * ((double)scrollOffset / maxScroll));
            return new Rectangle(track.X + 2, thumbY, track.Width - 4, thumbH);
        }

        private void ScrollPanel_Paint(object sender, PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            int maxScroll = GetMaxScroll();
            if (maxScroll <= 0) return;

            Rectangle track = GetScrollTrackRect();
            using (GraphicsPath tp = RoundedRect(track, 5))
            using (SolidBrush tb = new SolidBrush(Color.FromArgb(1, 56, 66)))
            using (Pen tpen = new Pen(Color.FromArgb(68, 148, 162), 1F))
            {
                g.FillPath(tb, tp);
                g.DrawPath(tpen, tp);
            }

            // Subtle up / down arrow indicators inside capsule track matching mockup
            int mx = track.X + track.Width / 2;
            using (SolidBrush arrowBrush = new SolidBrush(Color.FromArgb(148, 212, 222)))
            {
                g.FillPolygon(arrowBrush, new Point[] {
                    new Point(mx, track.Y + 4),
                    new Point(mx - 3, track.Y + 9),
                    new Point(mx + 3, track.Y + 9)
                });
                g.FillPolygon(arrowBrush, new Point[] {
                    new Point(mx, track.Bottom - 4),
                    new Point(mx - 3, track.Bottom - 9),
                    new Point(mx + 3, track.Bottom - 9)
                });
            }

            Rectangle thumb = GetScrollThumbRect();
            if (!thumb.IsEmpty)
            {
                Color thumbColor = scrollDragging
                    ? Color.FromArgb(146, 227, 240)
                    : (scrollHover ? Color.FromArgb(119, 188, 200) : Color.FromArgb(90, 166, 180));
                using (GraphicsPath thPath = RoundedRect(thumb, 3))
                using (SolidBrush thBrush = new SolidBrush(thumbColor))
                {
                    g.FillPath(thBrush, thPath);
                }
            }
        }

        private void ScrollPanel_MouseDown(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            int maxScroll = GetMaxScroll();
            if (maxScroll <= 0) return;

            Rectangle thumb = GetScrollThumbRect();
            Rectangle track = GetScrollTrackRect();
            if (thumb.Contains(e.Location))
            {
                scrollDragging = true;
                dragStartY = e.Y;
                dragStartOffset = scrollOffset;
                scrollPanel.Invalidate();
            }
            else if (track.Contains(e.Location) || (e.Y >= track.Top && e.Y <= track.Bottom))
            {
                int innerTop = track.Y + 14;
                int innerH = Math.Max(24, track.Height - 28);
                int usable = Math.Max(1, innerH - thumb.Height);
                double ratio = (double)(e.Y - innerTop - thumb.Height / 2) / usable;
                ratio = Math.Max(0.0, Math.Min(1.0, ratio));
                scrollOffset = (int)Math.Round(ratio * maxScroll);
                scrollDragging = true;
                dragStartY = e.Y;
                dragStartOffset = scrollOffset;
                listPanel.Invalidate();
                scrollPanel.Invalidate();
            }
        }

        private void ScrollPanel_MouseMove(object sender, MouseEventArgs e)
        {
            int maxScroll = GetMaxScroll();
            if (maxScroll <= 0)
            {
                scrollPanel.Cursor = Cursors.Default;
                return;
            }

            if (scrollDragging)
            {
                Rectangle track = GetScrollTrackRect();
                Rectangle thumb = GetScrollThumbRect();
                int innerH = Math.Max(24, track.Height - 28);
                int usable = Math.Max(1, innerH - thumb.Height);
                int deltaY = e.Y - dragStartY;
                int next = dragStartOffset + (int)Math.Round(((double)deltaY / usable) * maxScroll);
                scrollOffset = Math.Max(0, Math.Min(maxScroll, next));
                listPanel.Invalidate();
                scrollPanel.Invalidate();
                return;
            }

            bool over = GetScrollTrackRect().Contains(e.Location);
            if (over != scrollHover)
            {
                scrollHover = over;
                scrollPanel.Cursor = over ? Cursors.Hand : Cursors.Default;
                scrollPanel.Invalidate();
            }
        }

        private void UpdateScrollBar()
        {
            int maxScroll = GetMaxScroll();
            if (scrollOffset > maxScroll) scrollOffset = maxScroll;
            if (scrollOffset < 0) scrollOffset = 0;
            if (scrollPanel != null) scrollPanel.Invalidate();
        }

        private void ListPanel_MouseWheel(object sender, MouseEventArgs e)
        {
            int maxScroll = GetMaxScroll();
            scrollOffset = Math.Max(0, Math.Min(maxScroll, scrollOffset - e.Delta / 2));
            listPanel.Invalidate();
            if (scrollPanel != null) scrollPanel.Invalidate();
        }

        private Rectangle GetCardRect(int index)
        {
            int padX = 18;
            int w = Math.Max(260, listPanel.Width - padX - 8);
            int y = 6 + index * (CardHeight + CardGap) - scrollOffset;
            return new Rectangle(padX, y, w, CardHeight);
        }

        private void ListPanel_MouseMove(object sender, MouseEventArgs e)
        {
            int found = -1;
            for (int i = 0; i < visibleRelays.Count; i++)
            {
                Rectangle r = GetCardRect(i);
                if (r.Bottom < 0) continue;
                if (r.Top > listPanel.Height) break;
                if (r.Contains(e.Location)) { found = i; break; }
            }
            if (found != hoveredIndex)
            {
                hoveredIndex = found;
                listPanel.Cursor = found >= 0 ? Cursors.Hand : Cursors.Default;
                listPanel.Invalidate();
            }
        }

        private async void ListPanel_MouseClick(object sender, MouseEventArgs e)
        {
            for (int i = 0; i < visibleRelays.Count; i++)
            {
                Rectangle r = GetCardRect(i);
                if (r.Bottom < 0) continue;
                if (r.Top > listPanel.Height) break;
                if (r.Contains(e.Location))
                {
                    VpnRelay target = visibleRelays[i];
                    if ((connectedRelay != null && connectedRelay.IP == target.IP && connectedRelay.Port == target.Port) ||
                        (connectingRelay != null && connectingRelay.IP == target.IP && connectingRelay.Port == target.Port))
                    {
                        DisconnectCurrent();
                    }
                    else
                    {
                        await ConnectToRelayAsync(target);
                    }
                    break;
                }
            }
        }

        private void HeaderPanel_MouseClick(object sender, MouseEventArgs e)
        {
            if (connectedRelay != null || connectingRelay != null)
            {
                Rectangle shieldRect = new Rectangle(headerPanel.Width - 122, 28, 98, 102);
                if (shieldRect.Contains(e.Location))
                {
                    DisconnectCurrent();
                }
            }
            else if (hasErrorLog && !viewLogBtnRect.IsEmpty && viewLogBtnRect.Contains(e.Location))
            {
                string diagPath = Path.Combine(appDir, "last-connect-error.txt");
                if (File.Exists(diagPath))
                {
                    try
                    {
                        ProcessStartInfo ni = new ProcessStartInfo();
                        ni.FileName = "notepad.exe";
                        ni.Arguments = "\\"" + diagPath + "\\"";
                        ni.UseShellExecute = true;
                        Process.Start(ni);
                    }
                    catch { }
                }
            }
        }

        private void HeaderPanel_Paint(object sender, PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

            using (LinearGradientBrush grad = new LinearGradientBrush(
                new Rectangle(0, 0, headerPanel.Width, headerPanel.Height),
                BgTealGlow, BgTeal, 90F))
            {
                g.FillRectangle(grad, 0, 0, headerPanel.Width, headerPanel.Height);
            }

            if (connectingRelay != null)
            {
                using (Font headFont = new Font("Segoe UI", 19F, FontStyle.Bold))
                using (SolidBrush brush = new SolidBrush(TextWhite))
                {
                    g.DrawString("Connecting to:", headFont, brush, 24F, 18F);
                }
                Rectangle flagRect = new Rectangle(24, 62, 88, 54);
                DrawFlag(g, connectingRelay.CountryShort, flagRect, 5);
                using (Font countryFont = new Font("Segoe UI", 20F, FontStyle.Regular))
                using (Font ipFont = new Font("Segoe UI Light", 14.5F, FontStyle.Regular))
                using (Font metaFont = new Font("Segoe UI", 8.5F, FontStyle.Regular))
                using (SolidBrush brush = new SolidBrush(TextWhite))
                using (SolidBrush soft = new SolidBrush(TextSoft))
                {
                    g.DrawString(connectingRelay.CountryLong, countryFont, brush, 126F, 56F);
                    g.DrawString(connectingRelay.IP, ipFont, brush, 126F, 88F);
                    g.DrawString(statusHint, metaFont, soft, 126F, 114F);
                }
            }
            else if (connectedRelay == null)
            {
                using (Font titleFont = new Font("Segoe UI", 28F, FontStyle.Bold))
                using (SolidBrush brush = new SolidBrush(TextWhite))
                {
                    SizeF sz = g.MeasureString("Not connected", titleFont);
                    g.DrawString("Not connected", titleFont, brush, (headerPanel.Width - sz.Width) / 2F, 34F);
                }

                if (!string.IsNullOrEmpty(statusHint))
                {
                    using (Font subFont = new Font("Segoe UI", 8.8F, FontStyle.Regular))
                    using (SolidBrush brush = new SolidBrush(hasErrorLog ? SlowAmber : TextSoft))
                    {
                        RectangleF subRect = new RectangleF(18, 86, headerPanel.Width - 36, 36);
                        StringFormat sf = new StringFormat();
                        sf.Alignment = StringAlignment.Center;
                        sf.Trimming = StringTrimming.EllipsisCharacter;
                        g.DrawString(statusHint, subFont, brush, subRect, sf);
                    }
                }

                if (hasErrorLog)
                {
                    viewLogBtnRect = new Rectangle((headerPanel.Width - 96) / 2, 121, 96, 22);
                    using (GraphicsPath bp = RoundedRect(viewLogBtnRect, 6))
                    using (SolidBrush bb = new SolidBrush(Color.FromArgb(24, 92, 106)))
                    using (Pen pen = new Pen(Color.FromArgb(92, 174, 188), 1F))
                    using (Font bf = new Font("Segoe UI", 8F, FontStyle.Bold))
                    using (SolidBrush tb = new SolidBrush(TextWhite))
                    {
                        g.FillPath(bb, bp);
                        g.DrawPath(pen, bp);
                        StringFormat sf = new StringFormat();
                        sf.Alignment = StringAlignment.Center;
                        sf.LineAlignment = StringAlignment.Center;
                        g.DrawString("Open log", bf, tb, viewLogBtnRect, sf);
                    }
                }
                else
                {
                    viewLogBtnRect = Rectangle.Empty;
                }
            }
            else
            {
                string heading = "Connected to:";
                string displayedIp = !string.IsNullOrEmpty(verifiedExitIp) ? verifiedExitIp : connectedRelay.IP;
                string meta = "Verifying exit IPv4 through tunnel...";
                Color metaColor = TextSoft;
                int shieldState = 0;

                if (ipVerified)
                {
                    heading = "Connected to:";
                    meta = usedInteractiveService
                        ? "Verified IP · Full tunnel · No UAC · Click shield to disconnect"
                        : "Verified IP · Full tunnel · Click shield to disconnect";
                    metaColor = FastMint;
                    shieldState = 1;
                }
                else if (ipUnchangedWarning)
                {
                    heading = "IP unchanged:";
                    displayedIp = !string.IsNullOrEmpty(originalPublicIp) ? originalPublicIp : connectedRelay.IP;
                    meta = "Still on your real IP — try another relay";
                    metaColor = SlowAmber;
                    shieldState = 2;
                }
                else if (ipCheckTimedOut)
                {
                    heading = "No web reply:";
                    meta = "Relay may drop traffic — try another relay";
                    metaColor = SlowAmber;
                    shieldState = 2;
                }

                using (Font headFont = new Font("Segoe UI", 19.5F, FontStyle.Bold))
                using (SolidBrush brush = new SolidBrush(shieldState == 2 ? SlowAmber : TextWhite))
                {
                    g.DrawString(heading, headFont, brush, 24F, 18F);
                }

                Rectangle flagRect = new Rectangle(24, 62, 88, 54);
                DrawFlag(g, connectedRelay.CountryShort, flagRect, 5);

                using (Font countryFont = new Font("Segoe UI", 20F, FontStyle.Regular))
                using (Font ipFont = new Font("Segoe UI Light", 15.5F, FontStyle.Regular))
                using (Font metaFont = new Font("Segoe UI", 8.2F, FontStyle.Regular))
                using (SolidBrush brush = new SolidBrush(TextWhite))
                using (SolidBrush soft = new SolidBrush(metaColor))
                {
                    g.DrawString(connectedRelay.CountryLong, countryFont, brush, 126F, 56F);
                    g.DrawString(displayedIp, ipFont, brush, 126F, 88F);
                    g.DrawString(meta, metaFont, soft, 126F, 114F);
                }

                Rectangle shieldRect = new Rectangle(headerPanel.Width - 114, 34, 82, 88);
                DrawShieldCheck(g, shieldRect, shieldState);
            }

            using (Pen divPen = new Pen(DividerTeal, 1.5F))
            {
                g.DrawLine(divPen, 4, headerPanel.Height - 2, headerPanel.Width - 4, headerPanel.Height - 2);
            }
        }

        private void ListPanel_Paint(object sender, PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

            if (visibleRelays.Count == 0)
            {
                using (Font f = new Font("Segoe UI", 10.5F, FontStyle.Regular))
                using (SolidBrush b = new SolidBrush(TextSoft))
                {
                    string msg = isBusy
                        ? "Fetching and pinging VPN Gate + backup relays..."
                        : (allRelays.Count > 0 ? "No relays match your current filter." : "No relays loaded. Click Refresh in the top bar.");
                    SizeF sz = g.MeasureString(msg, f);
                    g.DrawString(msg, f, b, (listPanel.Width - sz.Width) / 2F, 64F);
                }
                return;
            }

            for (int i = 0; i < visibleRelays.Count; i++)
            {
                Rectangle rect = GetCardRect(i);
                if (rect.Bottom < 0) continue;
                if (rect.Top > listPanel.Height) break;

                VpnRelay r = visibleRelays[i];
                bool isConnected = connectedRelay != null && connectedRelay.IP == r.IP && connectedRelay.Port == r.Port;
                bool isConnecting = connectingRelay != null && connectingRelay.IP == r.IP && connectingRelay.Port == r.Port;
                Color bg = (isConnected || isConnecting) ? CardActiveTeal : (i == hoveredIndex ? CardHoverTeal : CardTeal);

                using (GraphicsPath path = RoundedRect(rect, 18))
                using (SolidBrush cardBrush = new SolidBrush(bg))
                using (Pen rimPen = new Pen(Color.FromArgb((isConnected || isConnecting) ? 120 : 40, 255, 255, 255), 1F))
                {
                    g.FillPath(cardBrush, path);
                    g.DrawPath(rimPen, path);
                }

                Rectangle flagRect = new Rectangle(rect.X + 10, rect.Y + 10, 108, rect.Height - 20);
                DrawFlag(g, r.CountryShort, flagRect, 13);

                Rectangle pwrRect = new Rectangle(rect.Right - 64, rect.Y + (rect.Height - 52) / 2, 52, 52);
                int metricX = rect.Right - 140;
                int textX = flagRect.Right + 12;
                int maxTextW = Math.Max(70, metricX - textX - 10);

                using (Font countryFont = new Font("Segoe UI", 14.5F, FontStyle.Regular))
                using (Font ipFont = new Font("Segoe UI Light", 10.6F, FontStyle.Regular))
                using (Font protoFont = new Font("Segoe UI", 6.8F, FontStyle.Bold))
                using (SolidBrush whiteBrush = new SolidBrush(TextWhite))
                using (SolidBrush protoBrush = new SolidBrush(r.VerifiedBackup ? FastMint : Color.FromArgb(182, 224, 232)))
                {
                    RectangleF cRect = new RectangleF(textX, rect.Y + 16, maxTextW, 28);
                    StringFormat sf = new StringFormat();
                    sf.Trimming = StringTrimming.EllipsisCharacter;
                    sf.FormatFlags = StringFormatFlags.NoWrap;
                    g.DrawString(r.CountryLong, countryFont, whiteBrush, cRect, sf);

                    RectangleF ipRect = new RectangleF(textX, rect.Y + 50, maxTextW, 22);
                    g.DrawString(r.IP, ipFont, whiteBrush, ipRect, sf);
                    SizeF ipSz = g.MeasureString(r.IP, ipFont);
                    string protoLabel = r.VerifiedBackup ? "TCP \\u2713" : r.Protocol.ToUpperInvariant();
                    float protoX = textX + ipSz.Width;
                    if (protoX + 26F < metricX - 4F)
                    {
                        RectangleF protoRect = new RectangleF(protoX, rect.Y + 53, Math.Max(20F, metricX - protoX - 4F), 18F);
                        g.DrawString(protoLabel, protoFont, protoBrush, protoRect, sf);
                    }
                }

                Color pingColor = r.EffectivePing < 90 ? FastMint : (r.EffectivePing > 220 ? SlowAmber : TextWhite);
                using (Font numFont = new Font("Segoe UI Light", 11F, FontStyle.Regular))
                using (Font unitFont = new Font("Segoe UI", 9.8F, FontStyle.Bold))
                using (SolidBrush whiteBrush = new SolidBrush(TextWhite))
                using (SolidBrush pingBrush = new SolidBrush(pingColor))
                {
                    string spd = Math.Round(r.SpeedMbps).ToString();
                    SizeF sSz = g.MeasureString(spd, numFont);
                    g.DrawString(spd, numFont, whiteBrush, metricX, rect.Y + 24);
                    g.DrawString("mbps", unitFont, whiteBrush, metricX + sSz.Width - 5, rect.Y + 25);

                    string png = r.EffectivePing < 9999 ? r.EffectivePing.ToString() : "--";
                    SizeF pSz = g.MeasureString(png, numFont);
                    g.DrawString(png, numFont, pingBrush, metricX, rect.Y + 48);
                    g.DrawString("ms", unitFont, pingBrush, metricX + pSz.Width - 5, rect.Y + 49);
                }

                DrawPowerButton(g, pwrRect, isConnected || isConnecting);
            }
        }

        private void DrawPowerButton(Graphics g, Rectangle rect, bool active)
        {
            Color stroke = active ? Color.FromArgb(236, 255, 255) : PowerDark;
            using (Pen pen = new Pen(stroke, 4.2F))
            {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                g.DrawEllipse(pen, rect);
                Rectangle arcRect = new Rectangle(rect.X + 14, rect.Y + 15, rect.Width - 28, rect.Height - 28);
                g.DrawArc(pen, arcRect, -55, 290);
                int cx = rect.X + rect.Width / 2;
                g.DrawLine(pen, cx, rect.Y + 11, cx, rect.Y + 24);
            }
        }

        private void DrawShieldCheck(Graphics g, Rectangle rect, int shieldState)
        {
            PointF[] pts = new PointF[]
            {
                new PointF(rect.X + rect.Width * 0.5F, rect.Y),
                new PointF(rect.Right, rect.Y + rect.Height * 0.16F),
                new PointF(rect.Right, rect.Y + rect.Height * 0.52F),
                new PointF(rect.X + rect.Width * 0.5F, rect.Bottom),
                new PointF(rect.X, rect.Y + rect.Height * 0.52F),
                new PointF(rect.X, rect.Y + rect.Height * 0.16F)
            };
            Color color = shieldState == 1 ? ShieldVerified : (shieldState == 2 ? SlowAmber : ShieldTeal);
            using (Pen pen = new Pen(color, 7F))
            {
                pen.LineJoin = LineJoin.Round;
                g.DrawPolygon(pen, pts);
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                if (shieldState == 2)
                {
                    float cx = rect.X + rect.Width * 0.5F;
                    g.DrawLine(pen, cx, rect.Y + rect.Height * 0.28F, cx, rect.Y + rect.Height * 0.54F);
                    using (SolidBrush dot = new SolidBrush(color))
                    {
                        g.FillEllipse(dot, cx - 4.5F, rect.Y + rect.Height * 0.65F, 9F, 9F);
                    }
                }
                else
                {
                    g.DrawLines(pen, new PointF[] {
                        new PointF(rect.X + rect.Width * 0.28F, rect.Y + rect.Height * 0.48F),
                        new PointF(rect.X + rect.Width * 0.44F, rect.Y + rect.Height * 0.64F),
                        new PointF(rect.X + rect.Width * 0.72F, rect.Y + rect.Height * 0.34F)
                    });
                }
            }
        }

        private Image TryGetCachedFlag(string iso)
        {
            if (string.IsNullOrEmpty(iso) || iso == "XX" || !IsoCodeRegex.IsMatch(iso)) return null;
            lock (flagLock)
            {
                Image cached;
                if (flagCache.TryGetValue(iso, out cached)) return cached;
                if (flagPending.Contains(iso)) return null;
            }

            string localPath = Path.Combine(flagsDir, iso.ToLowerInvariant() + ".png");
            try
            {
                if (File.Exists(localPath))
                {
                    byte[] bytes = File.ReadAllBytes(localPath);
                    if (bytes.Length > 32 && bytes.Length <= 150000)
                    {
                        using (MemoryStream ms = new MemoryStream(bytes))
                        using (Image tmp = Image.FromStream(ms))
                        {
                            Image copy = new Bitmap(tmp);
                            lock (flagLock) { flagCache[iso] = copy; }
                            return copy;
                        }
                    }
                }
            }
            catch { }

            lock (flagLock)
            {
                if (!flagPending.Add(iso)) return null;
            }

            Task.Run(delegate
            {
                try
                {
                    string url = "https://flagcdn.com/w160/" + iso.ToLowerInvariant() + ".png";
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                    req.Timeout = 6000;
                    req.ReadWriteTimeout = 6000;
                    req.UserAgent = "MVPN-Windows/1.5";
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (Stream s = resp.GetResponseStream())
                    using (MemoryStream ms = new MemoryStream())
                    {
                        byte[] buf = new byte[4096];
                        int read;
                        int total = 0;
                        while ((read = s.Read(buf, 0, buf.Length)) > 0)
                        {
                            total += read;
                            if (total > 150000) return;
                            ms.Write(buf, 0, read);
                        }
                        byte[] data = ms.ToArray();
                        if (data.Length < 32 || data[0] != 0x89 || data[1] != 0x50 || data[2] != 0x4E || data[3] != 0x47) return;
                        try { File.WriteAllBytes(localPath, data); } catch { }
                        using (MemoryStream ims = new MemoryStream(data))
                        using (Image tmp = Image.FromStream(ims))
                        {
                            Image copy = new Bitmap(tmp);
                            lock (flagLock) { flagCache[iso] = copy; }
                        }
                        if (IsHandleCreated && !IsDisposed)
                        {
                            try
                            {
                                BeginInvoke(new Action(delegate
                                {
                                    if (IsDisposed) return;
                                    if (listPanel != null) listPanel.Invalidate();
                                    if (headerPanel != null) headerPanel.Invalidate();
                                }));
                            }
                            catch { }
                        }
                    }
                }
                catch { }
                finally
                {
                    lock (flagLock) { flagPending.Remove(iso); }
                }
            });
            return null;
        }

        private void DrawHorizontalTri(Graphics g, Rectangle rect, Color c1, Color c2, Color c3)
        {
            int h = rect.Height / 3;
            using (SolidBrush b1 = new SolidBrush(c1)) g.FillRectangle(b1, rect.X, rect.Y, rect.Width, h);
            using (SolidBrush b2 = new SolidBrush(c2)) g.FillRectangle(b2, rect.X, rect.Y + h, rect.Width, h);
            using (SolidBrush b3 = new SolidBrush(c3)) g.FillRectangle(b3, rect.X, rect.Y + h * 2, rect.Width, rect.Height - h * 2);
        }

        private void DrawVerticalTri(Graphics g, Rectangle rect, Color c1, Color c2, Color c3)
        {
            int w = rect.Width / 3;
            using (SolidBrush b1 = new SolidBrush(c1)) g.FillRectangle(b1, rect.X, rect.Y, w, rect.Height);
            using (SolidBrush b2 = new SolidBrush(c2)) g.FillRectangle(b2, rect.X + w, rect.Y, w, rect.Height);
            using (SolidBrush b3 = new SolidBrush(c3)) g.FillRectangle(b3, rect.X + w * 2, rect.Y, rect.Width - w * 2, rect.Height);
        }

        private void DrawNordicCross(Graphics g, Rectangle rect, Color bg, Color cross, Color inner)
        {
            using (SolidBrush b = new SolidBrush(bg)) g.FillRectangle(b, rect);
            int cx = rect.X + (int)(rect.Width * 0.34);
            int cy = rect.Y + rect.Height / 2;
            int thick = Math.Max(6, rect.Height / 4);
            using (SolidBrush cb = new SolidBrush(cross))
            {
                g.FillRectangle(cb, cx - thick / 2, rect.Y, thick, rect.Height);
                g.FillRectangle(cb, rect.X, cy - thick / 2, rect.Width, thick);
            }
            if (inner.A > 0)
            {
                int ith = Math.Max(3, thick / 2);
                using (SolidBrush ib = new SolidBrush(inner))
                {
                    g.FillRectangle(ib, cx - ith / 2, rect.Y, ith, rect.Height);
                    g.FillRectangle(ib, rect.X, cy - ith / 2, rect.Width, ith);
                }
            }
        }

        private void DrawFlag(Graphics g, string code, Rectangle rect, int radius)
        {
            string iso = (code ?? "").Trim().ToUpperInvariant();
            using (GraphicsPath clip = RoundedRect(rect, radius))
            {
                Region oldClip = g.Clip;
                g.SetClip(clip, CombineMode.Intersect);

                Image realFlag = TryGetCachedFlag(iso);
                if (realFlag != null)
                {
                    InterpolationMode prev = g.InterpolationMode;
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.DrawImage(realFlag, rect);
                    g.InterpolationMode = prev;
                }
                else if (iso == "JP")
                {
                    g.FillRectangle(Brushes.White, rect);
                    int d = (int)(rect.Height * 0.58);
                    using (SolidBrush red = new SolidBrush(Color.FromArgb(188, 0, 45)))
                        g.FillEllipse(red, rect.X + (rect.Width - d) / 2, rect.Y + (rect.Height - d) / 2, d, d);
                }
                else if (iso == "KR")
                {
                    g.FillRectangle(Brushes.White, rect);
                    int d = (int)(rect.Height * 0.50);
                    int cx = rect.X + (rect.Width - d) / 2;
                    int cy = rect.Y + (rect.Height - d) / 2;
                    using (SolidBrush red = new SolidBrush(Color.FromArgb(205, 46, 58)))
                    using (SolidBrush blue = new SolidBrush(Color.FromArgb(0, 71, 160)))
                    {
                        g.FillPie(red, cx, cy, d, d, 180, 180);
                        g.FillPie(blue, cx, cy, d, d, 0, 180);
                    }
                }
                else if (iso == "US")
                {
                    int sh = Math.Max(2, rect.Height / 7);
                    using (SolidBrush red = new SolidBrush(Color.FromArgb(178, 34, 52)))
                    using (SolidBrush blue = new SolidBrush(Color.FromArgb(60, 59, 110)))
                    {
                        g.FillRectangle(Brushes.White, rect);
                        for (int sy = 0; sy < 4; sy++)
                            g.FillRectangle(red, rect.X, rect.Y + sy * sh * 2, rect.Width, sh);
                        g.FillRectangle(blue, rect.X, rect.Y, (int)(rect.Width * 0.44), (int)(rect.Height * 0.54));
                    }
                }
                else if (iso == "GB")
                {
                    using (SolidBrush blue = new SolidBrush(Color.FromArgb(1, 33, 105)))
                    using (Pen wp = new Pen(Color.White, 10F))
                    using (Pen rp = new Pen(Color.FromArgb(200, 16, 46), 5F))
                    {
                        g.FillRectangle(blue, rect);
                        g.DrawLine(wp, rect.Left, rect.Top, rect.Right, rect.Bottom);
                        g.DrawLine(wp, rect.Right, rect.Top, rect.Left, rect.Bottom);
                        g.DrawLine(rp, rect.Left, rect.Top, rect.Right, rect.Bottom);
                        g.DrawLine(rp, rect.Right, rect.Top, rect.Left, rect.Bottom);
                        g.FillRectangle(Brushes.White, rect.X + rect.Width / 2 - 7, rect.Y, 14, rect.Height);
                        g.FillRectangle(Brushes.White, rect.X, rect.Y + rect.Height / 2 - 7, rect.Width, 14);
                        using (SolidBrush rb = new SolidBrush(Color.FromArgb(200, 16, 46)))
                        {
                            g.FillRectangle(rb, rect.X + rect.Width / 2 - 4, rect.Y, 8, rect.Height);
                            g.FillRectangle(rb, rect.X, rect.Y + rect.Height / 2 - 4, rect.Width, 8);
                        }
                    }
                }
                else if (iso == "RU") DrawHorizontalTri(g, rect, Color.White, Color.FromArgb(0, 57, 166), Color.FromArgb(213, 43, 30));
                else if (iso == "IR") DrawHorizontalTri(g, rect, Color.FromArgb(35, 159, 64), Color.White, Color.FromArgb(218, 0, 0));
                else if (iso == "DE") DrawHorizontalTri(g, rect, Color.Black, Color.FromArgb(221, 0, 0), Color.FromArgb(255, 206, 0));
                else if (iso == "NL") DrawHorizontalTri(g, rect, Color.FromArgb(174, 28, 40), Color.White, Color.FromArgb(33, 70, 139));
                else if (iso == "AT") DrawHorizontalTri(g, rect, Color.FromArgb(237, 41, 57), Color.White, Color.FromArgb(237, 41, 57));
                else if (iso == "HU") DrawHorizontalTri(g, rect, Color.FromArgb(205, 42, 62), Color.White, Color.FromArgb(67, 111, 77));
                else if (iso == "BG") DrawHorizontalTri(g, rect, Color.White, Color.FromArgb(0, 150, 110), Color.FromArgb(214, 38, 18));
                else if (iso == "HR") DrawHorizontalTri(g, rect, Color.FromArgb(255, 0, 0), Color.White, Color.FromArgb(23, 23, 150));
                else if (iso == "EE") DrawHorizontalTri(g, rect, Color.FromArgb(0, 114, 206), Color.Black, Color.White);
                else if (iso == "LT") DrawHorizontalTri(g, rect, Color.FromArgb(253, 185, 19), Color.FromArgb(0, 106, 68), Color.FromArgb(193, 39, 45));
                else if (iso == "LV") DrawHorizontalTri(g, rect, Color.FromArgb(158, 48, 57), Color.White, Color.FromArgb(158, 48, 57));
                else if (iso == "FR") DrawVerticalTri(g, rect, Color.FromArgb(0, 85, 164), Color.White, Color.FromArgb(239, 65, 53));
                else if (iso == "IT") DrawVerticalTri(g, rect, Color.FromArgb(0, 146, 70), Color.White, Color.FromArgb(206, 43, 55));
                else if (iso == "IE") DrawVerticalTri(g, rect, Color.FromArgb(22, 155, 98), Color.White, Color.FromArgb(255, 136, 62));
                else if (iso == "BE") DrawVerticalTri(g, rect, Color.Black, Color.FromArgb(253, 218, 36), Color.FromArgb(239, 51, 64));
                else if (iso == "RO") DrawVerticalTri(g, rect, Color.FromArgb(0, 43, 127), Color.FromArgb(252, 209, 22), Color.FromArgb(206, 17, 38));
                else if (iso == "CA") DrawVerticalTri(g, rect, Color.FromArgb(255, 0, 0), Color.White, Color.FromArgb(255, 0, 0));
                else if (iso == "SE") DrawNordicCross(g, rect, Color.FromArgb(0, 106, 167), Color.FromArgb(254, 204, 0), Color.Transparent);
                else if (iso == "FI") DrawNordicCross(g, rect, Color.White, Color.FromArgb(0, 53, 128), Color.Transparent);
                else if (iso == "DK") DrawNordicCross(g, rect, Color.FromArgb(198, 12, 48), Color.White, Color.Transparent);
                else if (iso == "NO") DrawNordicCross(g, rect, Color.FromArgb(186, 12, 47), Color.White, Color.FromArgb(0, 32, 91));
                else if (iso == "UA")
                {
                    int h = rect.Height / 2;
                    using (SolidBrush b = new SolidBrush(Color.FromArgb(0, 91, 187))) g.FillRectangle(b, rect.X, rect.Y, rect.Width, h);
                    using (SolidBrush y = new SolidBrush(Color.FromArgb(255, 213, 0))) g.FillRectangle(y, rect.X, rect.Y + h, rect.Width, rect.Height - h);
                }
                else if (iso == "PL")
                {
                    int h = rect.Height / 2;
                    g.FillRectangle(Brushes.White, rect.X, rect.Y, rect.Width, h);
                    using (SolidBrush r = new SolidBrush(Color.FromArgb(220, 20, 60))) g.FillRectangle(r, rect.X, rect.Y + h, rect.Width, rect.Height - h);
                }
                else if (iso == "ID" || iso == "SG")
                {
                    int h = rect.Height / 2;
                    using (SolidBrush r = new SolidBrush(Color.FromArgb(206, 17, 38))) g.FillRectangle(r, rect.X, rect.Y, rect.Width, h);
                    g.FillRectangle(Brushes.White, rect.X, rect.Y + h, rect.Width, rect.Height - h);
                }
                else if (iso == "VN" || iso == "TR" || iso == "CN" || iso == "HK")
                {
                    Color rc = iso == "TR" ? Color.FromArgb(227, 10, 23) : Color.FromArgb(218, 37, 29);
                    using (SolidBrush r = new SolidBrush(rc)) g.FillRectangle(r, rect);
                }
                else if (iso == "CH")
                {
                    using (SolidBrush r = new SolidBrush(Color.FromArgb(213, 43, 30))) g.FillRectangle(r, rect);
                    int cx = rect.X + rect.Width / 2;
                    int cy = rect.Y + rect.Height / 2;
                    g.FillRectangle(Brushes.White, cx - 4, cy - 13, 8, 26);
                    g.FillRectangle(Brushes.White, cx - 13, cy - 4, 26, 8);
                }
                else if (iso == "TH")
                {
                    int s = Math.Max(4, rect.Height / 6);
                    using (SolidBrush r = new SolidBrush(Color.FromArgb(165, 25, 49)))
                    using (SolidBrush b = new SolidBrush(Color.FromArgb(45, 42, 74)))
                    {
                        g.FillRectangle(r, rect);
                        g.FillRectangle(Brushes.White, rect.X, rect.Y + s, rect.Width, rect.Height - s * 2);
                        g.FillRectangle(b, rect.X, rect.Y + s * 2, rect.Width, rect.Height - s * 4);
                    }
                }
                else
                {
                    using (SolidBrush bg = new SolidBrush(Color.FromArgb(14, 92, 108)))
                        g.FillRectangle(bg, rect);
                    using (Font f = new Font("Segoe UI", 16F, FontStyle.Bold))
                    using (SolidBrush white = new SolidBrush(Color.White))
                    {
                        string label = (string.IsNullOrEmpty(iso) || iso == "XX") ? "??" : iso;
                        SizeF sz = g.MeasureString(label, f);
                        g.DrawString(label, f, white, rect.X + (rect.Width - sz.Width) / 2F, rect.Y + (rect.Height - sz.Height) / 2F);
                    }
                }
                g.Clip = oldClip;
                using (Pen outline = new Pen(Color.FromArgb(32, 0, 0, 0), 1F))
                {
                    g.DrawPath(outline, clip);
                }
            }
        }

        private GraphicsPath RoundedRect(Rectangle bounds, int radius)
        {
            int d = radius * 2;
            GraphicsPath path = new GraphicsPath();
            path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        private static string ShortenCountry(string raw, string iso)
        {
            string code = (iso ?? "").Trim().ToUpperInvariant();
            string mapped;
            if (ShortNames.TryGetValue(code, out mapped)) return mapped;
            string cleaned = Regex.Replace(raw ?? "", @"\\s*\\([^)]*\\)\\s*", " ").Trim();
            cleaned = Regex.Replace(cleaned, @",\\s*(Islamic\\s+|Democratic\\s+|Bolivarian\\s+|Plurinational\\s+|United\\s+|Federal\\s+|Arab\\s+)*(Republic|Kingdom|Federation|State|Province|Territory).*$", "", RegexOptions.IgnoreCase).Trim();
            cleaned = Regex.Replace(cleaned, @"\\s+Federation$", "", RegexOptions.IgnoreCase).Trim();
            if (cleaned.Equals("Viet Nam", StringComparison.OrdinalIgnoreCase)) return "Vietnam";
            return string.IsNullOrEmpty(cleaned) ? (raw ?? "Unknown") : cleaned;
        }

        private static string FetchPublicIp()
        {
            string[] endpoints = new string[]
            {
                "https://api4.ipify.org",
                "https://ipv4.icanhazip.com",
                "https://checkip.amazonaws.com"
            };
            foreach (string url in endpoints)
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
                    req.Timeout = 5000;
                    req.ReadWriteTimeout = 5000;
                    req.UserAgent = "MVPN-Windows/1.3";
                    req.KeepAlive = false;
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream()))
                    {
                        string ip = (sr.ReadToEnd() ?? "").Trim();
                        if (IsPublicIpv4(ip)) return ip;
                    }
                }
                catch { }
            }
            return "";
        }

        private static string FetchText(string url, int timeoutMs)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            req.UserAgent = "MVPN-Windows/1.4";
            req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
            {
                return sr.ReadToEnd();
            }
        }

        private static string GetDictString(Dictionary<string, object> d, string key)
        {
            object val;
            if (d != null && d.TryGetValue(key, out val) && val != null) return val.ToString();
            return "";
        }

        private static double GetDictDouble(Dictionary<string, object> d, string key)
        {
            object val;
            if (d == null || !d.TryGetValue(key, out val) || val == null) return 0;
            double num = 0;
            double.TryParse(val.ToString(), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out num);
            return num;
        }

        private static int GetDictInt(Dictionary<string, object> d, string key)
        {
            return (int)Math.Round(GetDictDouble(d, key));
        }

        private static List<VpnRelay> FetchVerifiedBackupRelays(HashSet<string> existingKeys)
        {
            List<VpnRelay> result = new List<VpnRelay>();
            try
            {
                string json = FetchText(BackupPoolUrl, 12000);
                if (string.IsNullOrEmpty(json)) return result;

                JavaScriptSerializer js = new JavaScriptSerializer();
                js.MaxJsonLength = 32 * 1024 * 1024;
                Dictionary<string, object> root = js.DeserializeObject(json) as Dictionary<string, object>;
                if (root == null) return result;

                object serversObj;
                if (!root.TryGetValue("servers", out serversObj)) return result;
                object[] servers = serversObj as object[];
                if (servers == null) return result;

                List<KeyValuePair<string, KeyValuePair<int, VpnRelay>>> candidates = new List<KeyValuePair<string, KeyValuePair<int, VpnRelay>>>();
                HashSet<string> seen = new HashSet<string>(existingKeys, StringComparer.OrdinalIgnoreCase);

                foreach (object item in servers)
                {
                    Dictionary<string, object> s = item as Dictionary<string, object>;
                    if (s == null) continue;

                    Dictionary<string, object> probe = s.ContainsKey("vpn_probe") ? (s["vpn_probe"] as Dictionary<string, object>) : null;
                    if (probe == null) continue;
                    string status = GetDictString(probe, "status");
                    string proto = GetDictString(probe, "protocol").ToLowerInvariant();
                    if (!status.Equals("verified", StringComparison.OrdinalIgnoreCase) || proto != "tcp") continue;

                    string ip = GetDictString(s, "ip").Trim();
                    if (!IsPublicIpv4(ip)) continue;

                    Dictionary<string, object> cfg = s.ContainsKey("config") ? (s["config"] as Dictionary<string, object>) : null;
                    if (cfg == null) continue;
                    string cfgPath = GetDictString(cfg, "path").Trim();
                    if (!BackupConfigPathRegex.IsMatch(cfgPath)) continue;

                    int port = 0;
                    object ptObj;
                    if (s.TryGetValue("probe_targets", out ptObj))
                    {
                        object[] pts = ptObj as object[];
                        if (pts != null && pts.Length > 0)
                        {
                            Dictionary<string, object> pt0 = pts[0] as Dictionary<string, object>;
                            if (pt0 != null) port = GetDictInt(pt0, "port");
                        }
                    }
                    if (port < 1 || port > 65535) port = GetDictInt(probe, "port");
                    if (port < 1 || port > 65535) port = GetDictInt(s, "tcp_port");
                    if (port < 1 || port > 65535) port = 443;

                    string dedupeKey = ip + ":" + port + ":tcp";
                    if (seen.Contains(dedupeKey)) continue;
                    seen.Add(dedupeKey);

                    string cCode = GetDictString(s, "country_code").Trim().ToUpperInvariant();
                    if (string.IsNullOrEmpty(cCode)) cCode = GetDictString(s, "country_short").Trim().ToUpperInvariant();
                    cCode = Regex.Replace(cCode, @"[^A-Z]", "");
                    if (cCode.Length > 2) cCode = cCode.Substring(0, 2);
                    if (string.IsNullOrEmpty(cCode)) cCode = "XX";

                    string cName = GetDictString(s, "country_name").Trim();
                    if (string.IsNullOrEmpty(cName)) cName = GetDictString(s, "country_long").Trim();
                    if (string.IsNullOrEmpty(cName)) cName = cCode == "XX" ? ip : cCode;

                    VpnRelay r = new VpnRelay();
                    r.HostName = GetDictString(s, "hostname");
                    r.IP = ip;
                    r.CountryRaw = cName;
                    r.CountryShort = cCode;
                    r.CountryLong = ShortenCountry(r.CountryRaw, r.CountryShort);
                    double speedBps = GetDictDouble(s, "speed_bps");
                    r.SpeedMbps = Math.Round(speedBps / 1000000.0, 1);
                    int httpsMs = GetDictInt(probe, "https_ms");
                    int repPing = GetDictInt(s, "ping_ms");
                    r.ReportedPing = repPing > 0 ? repPing : (httpsMs > 0 ? httpsMs : 0);
                    r.Sessions = GetDictInt(s, "num_vpn_sessions");
                    r.Protocol = "tcp";
                    r.Port = port;
                    r.OvpnConfig = "";
                    r.VerifiedBackup = true;
                    r.BackupConfigPath = cfgPath;

                    string lastOk = GetDictString(probe, "last_success_at");
                    int sortMs = httpsMs > 0 ? httpsMs : 9999;
                    candidates.Add(new KeyValuePair<string, KeyValuePair<int, VpnRelay>>(lastOk, new KeyValuePair<int, VpnRelay>(sortMs, r)));
                }

                result = candidates
                    .OrderByDescending(delegate(KeyValuePair<string, KeyValuePair<int, VpnRelay>> c) { return c.Key; })
                    .ThenBy(delegate(KeyValuePair<string, KeyValuePair<int, VpnRelay>> c) { return c.Value.Key; })
                    .Take(60)
                    .Select(delegate(KeyValuePair<string, KeyValuePair<int, VpnRelay>> c) { return c.Value.Value; })
                    .ToList();
            }
            catch { }
            return result;
        }

        private string DownloadBackupOvpnConfig(VpnRelay relay)
        {
            if (relay == null || string.IsNullOrEmpty(relay.BackupConfigPath)) return "";
            if (!BackupConfigPathRegex.IsMatch(relay.BackupConfigPath)) return "";
            string json = FetchText(BackupPoolBaseUrl + relay.BackupConfigPath, 12000);
            JavaScriptSerializer js = new JavaScriptSerializer();
            js.MaxJsonLength = 8 * 1024 * 1024;
            Dictionary<string, object> obj = js.DeserializeObject(json) as Dictionary<string, object>;
            if (obj == null) return "";
            string b64 = GetDictString(obj, "openvpn_config_base64").Trim();
            if (string.IsNullOrEmpty(b64)) return "";
            string ovpn = Encoding.UTF8.GetString(Convert.FromBase64String(b64));
            if (!ovpn.Contains("remote ") || !ovpn.Contains("<ca>")) return "";
            return SanitizeAndRewriteOvpn(ovpn, relay.IP, relay.Port);
        }

        private async Task LoadAndPingAsync()
        {
            if (isBusy) return;
            isBusy = true;
            statusHint = "Fetching live VPN Gate + backup pool...";
            headerPanel.Invalidate();

            try
            {
                List<VpnRelay> parsed = new List<VpnRelay>();
                bool usedMirrorCsv = false;
                try
                {
                    string csv = await Task.Run(delegate { return FetchText(PrimaryCsvUrl, 10000); });
                    parsed = ParseCsv(csv);
                }
                catch { }

                if (parsed.Count < 5)
                {
                    usedMirrorCsv = true;
                    try
                    {
                        string mirrorCsv = await Task.Run(delegate { return FetchText(BackupCsvUrl, 12000); });
                        parsed = ParseCsv(mirrorCsv);
                    }
                    catch { }
                }

                HashSet<string> existingKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (VpnRelay pr in parsed)
                {
                    existingKeys.Add(pr.IP + ":" + pr.Port + ":" + pr.Protocol);
                }

                List<VpnRelay> backupRelays = await Task.Run(delegate { return FetchVerifiedBackupRelays(existingKeys); });
                if (backupRelays.Count > 0)
                {
                    parsed.AddRange(backupRelays);
                }

                if (parsed.Count == 0)
                {
                    throw new Exception("Both VPN Gate and backup pool were unreachable.");
                }

                allRelays = parsed;
                ApplyFilter();
                statusHint = "Pinging " + parsed.Count + " relays by direct IP...";
                headerPanel.Invalidate();

                int done = 0;
                using (SemaphoreSlim sem = new SemaphoreSlim(16))
                {
                    List<Task> tasks = new List<Task>();
                    foreach (VpnRelay item in parsed)
                    {
                        VpnRelay r = item;
                        tasks.Add(Task.Run(async delegate
                        {
                            await sem.WaitAsync();
                            try
                            {
                                r.MeasuredPing = ProbeTcp(r.IP, r.Protocol == "tcp" ? r.Port : 443, 1500);
                                int cur = Interlocked.Increment(ref done);
                                if (cur % 10 == 0 || cur == parsed.Count)
                                {
                                    if (IsHandleCreated && !IsDisposed)
                                    {
                                        try
                                        {
                                            BeginInvoke(new Action(delegate
                                            {
                                                if (IsDisposed) return;
                                                SortRelays();
                                                ApplyFilter();
                                                statusHint = cur < parsed.Count ? ("Pinging " + cur + " / " + parsed.Count + "...") : (parsed.Count + " locations · sorted fastest first");
                                                headerPanel.Invalidate();
                                            }));
                                        }
                                        catch { }
                                    }
                                }
                            }
                            finally { sem.Release(); }
                        }));
                    }
                    await Task.WhenAll(tasks);
                }

                SortRelays();
                ApplyFilter();
                statusHint = allRelays.Count + " locations" + (backupRelays.Count > 0 ? " (incl. " + backupRelays.Count + " verified TCP)" : "") + (usedMirrorCsv ? " · backup mirror" : " · direct IP");
            }
            catch (Exception ex)
            {
                statusHint = "Sync error: " + ex.Message;
            }
            finally
            {
                isBusy = false;
                headerPanel.Invalidate();
            }
        }

        private void SortRelays()
        {
            allRelays = allRelays
                .OrderBy(delegate(VpnRelay r)
                {
                    if (r.MeasuredPing > 0 && r.Protocol == "tcp" && r.VerifiedBackup) return 0; // verified backup TCP reachable
                    if (r.MeasuredPing > 0 && r.Protocol == "tcp") return 1;                     // direct TCP OpenVPN port verified
                    if (r.MeasuredPing > 0) return 2;                                            // UDP relay (only TCP 443 probed)
                    if (r.VerifiedBackup) return 3;                                              // HTTPS-tested backup TCP
                    if (r.ReportedPing > 0) return 4;                                            // reported estimate
                    return 5;
                })
                .ThenBy(delegate(VpnRelay r) { return r.EffectivePing; })
                .ThenByDescending(delegate(VpnRelay r) { return r.SpeedMbps; })
                .ToList();
        }

        private static bool IsPublicIpv4(string ip)
        {
            IPAddress addr;
            if (!IPAddress.TryParse(ip, out addr) || addr.AddressFamily != AddressFamily.InterNetwork) return false;
            byte[] b = addr.GetAddressBytes();
            if (b[0] == 0 || b[0] == 10 || b[0] == 127 || b[0] >= 224) return false;
            if (b[0] == 169 && b[1] == 254) return false;
            if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return false;
            if (b[0] == 192 && b[1] == 168) return false;
            return true;
        }

        private static int ProbeTcp(string ip, int port, int timeoutMs)
        {
            if (!IsPublicIpv4(ip) || port < 1 || port > 65535) return -1;
            using (TcpClient client = new TcpClient())
            {
                Stopwatch sw = Stopwatch.StartNew();
                try
                {
                    IAsyncResult ar = client.BeginConnect(ip, port, null, null);
                    if (ar.AsyncWaitHandle.WaitOne(timeoutMs, false) && client.Connected)
                    {
                        sw.Stop();
                        client.EndConnect(ar);
                        return Math.Max(1, (int)sw.ElapsedMilliseconds);
                    }
                }
                catch { }
                return -1;
            }
        }

        private List<VpnRelay> ParseCsv(string csv)
        {
            List<VpnRelay> list = new List<VpnRelay>();
            string[] lines = csv.Split(new[] { "\\r\\n", "\\n" }, StringSplitOptions.RemoveEmptyEntries);
            foreach (string line in lines)
            {
                if (line.StartsWith("*") || line.StartsWith("#")) continue;
                string[] cols = line.Split(',');
                if (cols.Length < 15) continue;
                string ip = cols[1].Trim();
                if (!IsPublicIpv4(ip)) continue;
                string b64 = cols[14].Trim();
                if (string.IsNullOrEmpty(b64)) continue;

                string ovpn;
                try { ovpn = Encoding.UTF8.GetString(Convert.FromBase64String(b64)); }
                catch { continue; }
                if (!ovpn.Contains("remote ") || !ovpn.Contains("<ca>")) continue;

                VpnRelay r = new VpnRelay();
                r.HostName = cols[0].Trim();
                r.IP = ip;
                r.CountryRaw = cols[5].Trim();
                r.CountryShort = cols[6].Trim().ToUpperInvariant();
                r.CountryLong = ShortenCountry(r.CountryRaw, r.CountryShort);
                int rp = 0; int.TryParse(cols[3], out rp); r.ReportedPing = rp;
                double bps = 0; double.TryParse(cols[4], out bps); r.SpeedMbps = Math.Round(bps / 1000000.0, 1);
                int sess = 0; int.TryParse(cols[7], out sess); r.Sessions = sess;
                r.Protocol = Regex.IsMatch(ovpn, @"^\\s*proto\\s+udp\\b", RegexOptions.IgnoreCase | RegexOptions.Multiline) ? "udp" : "tcp";
                Match pm = Regex.Match(ovpn, @"^\\s*remote\\s+[\\w\\.\\-]+\\s+(\\d+)", RegexOptions.IgnoreCase | RegexOptions.Multiline);
                int port = 443; if (pm.Success) int.TryParse(pm.Groups[1].Value, out port);
                r.Port = (port >= 1 && port <= 65535) ? port : 443;
                r.OvpnConfig = SanitizeAndRewriteOvpn(ovpn, r.IP, r.Port);
                list.Add(r);
                if (list.Count >= 120) break;
            }
            return list;
        }

        private string SanitizeAndRewriteOvpn(string raw, string ip, int defaultPort)
        {
            StringBuilder sb = new StringBuilder();
            bool hasRedirectGateway = false;
            string[] lines = raw.Replace("\\r\\n", "\\n").Split('\\n');

            foreach (string ln in lines)
            {
                string trimmed = ln.Trim();
                if (trimmed.Length > 0 && !trimmed.StartsWith("#") && !trimmed.StartsWith(";"))
                {
                    string[] parts = trimmed.Split(new[] { ' ', '\\t' }, StringSplitOptions.RemoveEmptyEntries);
                    string dir = parts[0].ToLowerInvariant();

                    if (BlockedDirectives.Contains(dir) ||
                        dir == "route-method" ||
                        dir == "resolv-retry" ||
                        dir == "mssfix" ||
                        dir == "tun-mtu" ||
                        dir == "data-ciphers" ||
                        dir == "data-ciphers-fallback" ||
                        dir == "tls-cipher" ||
                        dir == "tls-cert-profile" ||
                        dir == "connect-timeout" ||
                        dir == "connect-retry" ||
                        dir == "ping" ||
                        dir == "ping-restart" ||
                        dir == "ping-timer-rem" ||
                        dir == "persist-key" ||
                        dir == "compat-mode")
                    {
                        continue;
                    }
                    if (dir == "remote" && parts.Length >= 2)
                    {
                        int p = defaultPort;
                        if (parts.Length >= 3) int.TryParse(parts[2], out p);
                        if (p < 1 || p > 65535) p = defaultPort;
                        string protoSuffix = "";
                        if (parts.Length >= 4)
                        {
                            string ps = parts[3].ToLowerInvariant();
                            if (ps == "tcp" || ps == "tcp-client" || ps == "udp" || ps == "tcp4" || ps == "udp4")
                            {
                                protoSuffix = " " + ps;
                            }
                        }
                        sb.AppendLine("remote " + ip + " " + p + protoSuffix);
                        continue;
                    }
                    if (dir == "redirect-gateway")
                    {
                        hasRedirectGateway = true;
                    }
                }
                sb.AppendLine(ln);
            }

            sb.AppendLine();
            sb.AppendLine("# MVPN full-tunnel IPv4 routing, MTU clamping, keepalives & OpenVPN 2.6/2.7 compatibility");
            if (!hasRedirectGateway) sb.AppendLine("redirect-gateway def1 bypass-dhcp");
            sb.AppendLine("route-delay 2");
            sb.AppendLine("resolv-retry 10");
            sb.AppendLine("connect-timeout 12");
            sb.AppendLine("connect-retry 2 5");
            sb.AppendLine("ping 15");
            sb.AppendLine("ping-restart 60");
            sb.AppendLine("ping-timer-rem");
            sb.AppendLine("tun-mtu 1500");
            sb.AppendLine("mssfix 1360");
            sb.AppendLine("ignore-unknown-option block-ipv6 data-ciphers data-ciphers-fallback tls-cipher tls-cert-profile compat-mode");
            sb.AppendLine("block-ipv6");
            sb.AppendLine("pull-filter ignore \\"block-outside-dns\\"");
            sb.AppendLine("dhcp-option DNS 1.1.1.1");
            sb.AppendLine("dhcp-option DNS 8.8.8.8");
            sb.AppendLine("compat-mode 2.4.0");
            sb.AppendLine("data-ciphers AES-128-CBC:AES-256-GCM:AES-128-GCM:CHACHA20-POLY1305:AES-256-CBC");
            sb.AppendLine("data-ciphers-fallback AES-128-CBC");
            sb.AppendLine("tls-cipher DEFAULT:@SECLEVEL=0");
            sb.AppendLine("tls-cert-profile insecure");
            return sb.ToString();
        }

        private static void FlushDnsCache()
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "ipconfig.exe";
                psi.Arguments = "/flushdns";
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
            }
            catch { }
        }

        private static string GetOpenVpnInstallDirFromRegistry()
        {
            try
            {
                RegistryView[] views = new RegistryView[] { RegistryView.Registry64, RegistryView.Registry32 };
                foreach (RegistryView v in views)
                {
                    using (RegistryKey baseKey = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, v))
                    using (RegistryKey key = baseKey.OpenSubKey("SOFTWARE\\\\OpenVPN"))
                    {
                        if (key != null)
                        {
                            string dir = key.GetValue("") as string;
                            if (!string.IsNullOrEmpty(dir)) return dir.Trim();
                        }
                    }
                }
            }
            catch { }
            return null;
        }

        private string FindOpenVpnEngine()
        {
            string regDir = GetOpenVpnInstallDirFromRegistry();
            string prog64 = Environment.GetEnvironmentVariable("ProgramW6432") ?? "";
            string prog = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string prog86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string[] candidates = new string[]
            {
                Path.Combine(appDir, "openvpn", "openvpn.exe"),
                !string.IsNullOrEmpty(regDir) ? Path.Combine(regDir, "bin", "openvpn.exe") : "",
                !string.IsNullOrEmpty(prog64) ? Path.Combine(prog64, "OpenVPN", "bin", "openvpn.exe") : "",
                Path.Combine(prog, "OpenVPN", "bin", "openvpn.exe"),
                Path.Combine(prog86, "OpenVPN", "bin", "openvpn.exe")
            };
            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
            }
            return null;
        }

        private string FindOpenVpnGui()
        {
            string regDir = GetOpenVpnInstallDirFromRegistry();
            string prog64 = Environment.GetEnvironmentVariable("ProgramW6432") ?? "";
            string prog = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string prog86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string[] candidates = new string[]
            {
                !string.IsNullOrEmpty(regDir) ? Path.Combine(regDir, "bin", "openvpn-gui.exe") : "",
                !string.IsNullOrEmpty(prog64) ? Path.Combine(prog64, "OpenVPN", "bin", "openvpn-gui.exe") : "",
                Path.Combine(prog, "OpenVPN", "bin", "openvpn-gui.exe"),
                Path.Combine(prog86, "OpenVPN", "bin", "openvpn-gui.exe")
            };
            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
            }
            return null;
        }

        private string ResolveOpenVpnGuiDir(string valueName, string fallback)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey("Software\\\\OpenVPN-GUI"))
                {
                    if (key != null)
                    {
                        string val = key.GetValue(valueName) as string;
                        if (!string.IsNullOrEmpty(val))
                        {
                            string expanded = Environment.ExpandEnvironmentVariables(val.Trim());
                            if (!string.IsNullOrEmpty(expanded)) return expanded;
                        }
                    }
                }
            }
            catch { }
            return fallback;
        }

        private static string GetInteractiveServiceState()
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "sc.exe";
                psi.Arguments = "query OpenVPNServiceInteractive";
                psi.UseShellExecute = false;
                psi.RedirectStandardOutput = true;
                psi.CreateNoWindow = true;
                using (Process p = Process.Start(psi))
                {
                    string output = p.StandardOutput.ReadToEnd();
                    p.WaitForExit(3000);
                    if (output.IndexOf("RUNNING", StringComparison.OrdinalIgnoreCase) >= 0) return "RUNNING";
                    if (output.IndexOf("STOPPED", StringComparison.OrdinalIgnoreCase) >= 0) return "STOPPED";
                    if (output.IndexOf("START_PENDING", StringComparison.OrdinalIgnoreCase) >= 0) return "RUNNING";
                    return "MISSING";
                }
            }
            catch { return "MISSING"; }
        }

        private static bool IsOpenVpnGuiRunning()
        {
            try { return Process.GetProcessesByName("openvpn-gui").Length > 0; }
            catch { return false; }
        }

        private static void WriteUtf8NoBom(string path, string content)
        {
            // OpenVPN fails to parse line 1 if .NET writes a UTF-8 BOM (EF BB BF)
            File.WriteAllText(path, content, new UTF8Encoding(false));
        }

        private static string ReadLogTailFromOffset(string path, long offset)
        {
            try
            {
                if (!File.Exists(path)) return "";
                using (FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                {
                    if (offset > 0 && fs.Length >= offset)
                    {
                        fs.Seek(offset, SeekOrigin.Begin);
                    }
                    using (StreamReader sr = new StreamReader(fs))
                    {
                        return sr.ReadToEnd();
                    }
                }
            }
            catch { return ""; }
        }

        private static string DescribeLogStage(string logText, bool interactiveMode)
        {
            if (string.IsNullOrEmpty(logText))
            {
                return interactiveMode
                    ? "Waiting for OpenVPN GUI to start tunnel..."
                    : "Starting OpenVPN daemon...";
            }
            if (logText.Contains("ROUTE_GATEWAY") || logText.Contains("add_route") || logText.Contains("TUN/TAP device") || logText.Contains("Wintun"))
                return "Applying routes & virtual adapter...";
            if (logText.Contains("PUSH_REPLY") || logText.Contains("PUSH: Received"))
                return "Received tunnel settings from relay...";
            if (logText.Contains("Peer Connection Initiated"))
                return "Authenticated — requesting tunnel IP...";
            if (logText.Contains("VERIFY OK") || logText.Contains("TLS: Initial packet") || logText.Contains("TLS"))
                return "Completing TLS handshake...";
            if (logText.Contains("Attempting to establish TCP") || logText.Contains("UDP link remote") || logText.Contains("TCP/UDP"))
                return "Connecting to relay IP...";
            return "Negotiating OpenVPN tunnel...";
        }

        private Task ConnectToRelayAsync(VpnRelay relay)
        {
            return ConnectToRelayAsync(relay, false);
        }

        private async Task ConnectToRelayAsync(VpnRelay relay, bool retryWithAuth)
        {
            DisconnectCurrent();

            string openVpnGui = FindOpenVpnGui();
            string openVpnBin = FindOpenVpnEngine();
            string svcState = await Task.Run(delegate { return GetInteractiveServiceState(); });
            bool serviceReady = openVpnGui != null && svcState == "RUNNING";

            if (openVpnGui == null && openVpnBin == null)
            {
                DialogResult res = MessageBox.Show(
                    "Windows needs OpenVPN installed once (with Interactive Service) so MVPN can connect without asking for admin every time.\\n\\nInstall OpenVPN automatically using winget now?",
                    "MVPN — One-Time Setup",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Information
                );
                if (res == DialogResult.Yes)
                {
                    try
                    {
                        ProcessStartInfo wi = new ProcessStartInfo();
                        wi.FileName = "winget.exe";
                        wi.Arguments = "install --id OpenVPNTechnologies.OpenVPN --exact --accept-source-agreements --accept-package-agreements";
                        wi.UseShellExecute = true;
                        Process.Start(wi);
                    }
                    catch (Exception ex)
                    {
                        MessageBox.Show("Could not start winget: " + ex.Message, "MVPN", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    }
                }
                return;
            }

            connectingRelay = relay;
            ipVerified = false;
            ipUnchangedWarning = false;
            ipCheckTimedOut = false;
            hasErrorLog = false;
            usedInteractiveService = false;
            verifiedExitIp = "";
            initialLogOffset = 0;
            statusHint = "Checking current IPv4 & preparing tunnel...";
            headerPanel.Invalidate();
            listPanel.Invalidate();

            CancellationTokenSource cts = new CancellationTokenSource();
            connectCts = cts;

            originalPublicIp = await Task.Run(delegate { return FetchPublicIp(); });
            if (cts.IsCancellationRequested) return;

            if (string.IsNullOrEmpty(relay.OvpnConfig) && !string.IsNullOrEmpty(relay.BackupConfigPath))
            {
                statusHint = "Downloading verified backup OpenVPN config...";
                headerPanel.Invalidate();
                try
                {
                    string fetchedCfg = await Task.Run(delegate { return DownloadBackupOvpnConfig(relay); });
                    if (cts.IsCancellationRequested) return;
                    if (string.IsNullOrEmpty(fetchedCfg))
                    {
                        connectingRelay = null;
                        statusHint = "Backup config unavailable — try another relay.";
                        headerPanel.Invalidate();
                        listPanel.Invalidate();
                        return;
                    }
                    relay.OvpnConfig = fetchedCfg;
                }
                catch
                {
                    connectingRelay = null;
                    statusHint = "Could not download backup config — try another relay.";
                    headerPanel.Invalidate();
                    listPanel.Invalidate();
                    return;
                }
            }

            string effectiveCfgDir = ResolveOpenVpnGuiDir("config_dir", guiConfigDir);
            string effectiveLogDir = ResolveOpenVpnGuiDir("log_dir", guiLogDir);
            string prog64 = Environment.GetEnvironmentVariable("ProgramW6432") ?? "";
            List<string> candidateLogs = new List<string>();
            candidateLogs.Add(Path.Combine(effectiveLogDir, GuiProfileName + ".log"));
            candidateLogs.Add(Path.Combine(guiLogDir, GuiProfileName + ".log"));
            if (!string.IsNullOrEmpty(prog64)) candidateLogs.Add(Path.Combine(prog64, "OpenVPN", "log", GuiProfileName + ".log"));

            if (serviceReady)
            {
                usedInteractiveService = true;
                try { Directory.CreateDirectory(effectiveCfgDir); } catch { }
                try { Directory.CreateDirectory(effectiveLogDir); } catch { }
                try { Directory.CreateDirectory(guiConfigDir); } catch { }

                statusHint = "Resetting OpenVPN GUI...";
                headerPanel.Invalidate();
                await ResetOpenVpnGuiAsync(openVpnGui, cts.Token);
                if (cts.IsCancellationRequested) return;

                string cfgPath = Path.Combine(effectiveCfgDir, GuiProfileName + ".ovpn");
                string ovpnToWrite = retryWithAuth
                    ? (relay.OvpnConfig + "\\r\\nauth-user-pass mvpn-auth.txt\\r\\n")
                    : relay.OvpnConfig;
                if (retryWithAuth)
                {
                    try { WriteUtf8NoBom(Path.Combine(effectiveCfgDir, "mvpn-auth.txt"), "vpn\\nvpn\\n"); } catch { }
                    try { WriteUtf8NoBom(Path.Combine(guiConfigDir, "mvpn-auth.txt"), "vpn\\nvpn\\n"); } catch { }
                }
                WriteUtf8NoBom(cfgPath, ovpnToWrite);
                if (!string.Equals(effectiveCfgDir, guiConfigDir, StringComparison.OrdinalIgnoreCase))
                {
                    try { WriteUtf8NoBom(Path.Combine(guiConfigDir, GuiProfileName + ".ovpn"), ovpnToWrite); } catch { }
                }

                activeLogPath = Path.Combine(effectiveLogDir, GuiProfileName + ".log");
                try
                {
                    if (File.Exists(activeLogPath)) File.Delete(activeLogPath);
                    initialLogOffset = 0;
                }
                catch
                {
                    try { initialLogOffset = new FileInfo(activeLogPath).Length; } catch { initialLogOffset = 0; }
                }

                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = openVpnGui;
                    psi.Arguments = "--connect \\"" + GuiProfileName + ".ovpn\\" --silent_connection 1";
                    psi.UseShellExecute = true;
                    Process.Start(psi);
                }
                catch (Exception ex)
                {
                    connectingRelay = null;
                    statusHint = "Could not launch OpenVPN GUI: " + ex.Message;
                    headerPanel.Invalidate();
                    listPanel.Invalidate();
                    return;
                }

                statusHint = retryWithAuth ? "Retrying with vpn/vpn credentials..." : "Starting tunnel (no UAC)...";
                headerPanel.Invalidate();
            }
            else
            {
                string safeFile = Regex.Replace(("mvpn-" + relay.CountryShort + "-" + relay.IP + "-" + relay.Port).ToLowerInvariant(), @"[^a-z0-9._-]", "-") + ".ovpn";
                string cfgPath = Path.Combine(profileDir, safeFile);
                string ovpnToWrite = retryWithAuth
                    ? (relay.OvpnConfig + "\\r\\nauth-user-pass mvpn-auth.txt\\r\\n")
                    : relay.OvpnConfig;
                if (retryWithAuth)
                {
                    try { WriteUtf8NoBom(Path.Combine(profileDir, "mvpn-auth.txt"), "vpn\\nvpn\\n"); } catch { }
                }
                WriteUtf8NoBom(cfgPath, ovpnToWrite);

                activeLogPath = logPath;
                initialLogOffset = 0;
                try { if (File.Exists(logPath)) File.Delete(logPath); } catch { }
                try { if (File.Exists(pidPath)) File.Delete(pidPath); } catch { }

                string whyUac = openVpnGui == null
                    ? "OpenVPN GUI missing — re-run Setup for no UAC"
                    : ("Interactive Service " + svcState.ToLowerInvariant() + " — re-run Setup for no UAC");

                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = openVpnBin;
                    psi.Arguments = "--config \\"" + cfgPath + "\\" --log \\"" + logPath + "\\" --writepid \\"" + pidPath + "\\" --verb 3";
                    psi.UseShellExecute = true;
                    psi.Verb = "runas";
                    psi.WindowStyle = ProcessWindowStyle.Hidden;
                    openVpnProcess = Process.Start(psi);
                }
                catch (Exception ex)
                {
                    connectingRelay = null;
                    statusHint = "Admin prompt cancelled (" + whyUac + ")";
                    headerPanel.Invalidate();
                    listPanel.Invalidate();
                    return;
                }

                statusHint = whyUac;
                headerPanel.Invalidate();
            }

            // Monitor the active OpenVPN log until tunnel initializes (or fails)
            bool succeeded = false;
            string errorReason = "";
            string lastLogText = "";
            Stopwatch sw = Stopwatch.StartNew();

            while (sw.ElapsedMilliseconds < 35000 && !cts.IsCancellationRequested)
            {
                await Task.Delay(600);
                if (cts.IsCancellationRequested) return;

                string logText = ReadLogTailFromOffset(activeLogPath, initialLogOffset);
                if (string.IsNullOrEmpty(logText) && usedInteractiveService)
                {
                    foreach (string cand in candidateLogs)
                    {
                        if (string.Equals(cand, activeLogPath, StringComparison.OrdinalIgnoreCase)) continue;
                        string altText = ReadLogTailFromOffset(cand, 0);
                        if (!string.IsNullOrEmpty(altText))
                        {
                            activeLogPath = cand;
                            initialLogOffset = 0;
                            logText = altText;
                            break;
                        }
                    }
                }
                lastLogText = logText;

                if (logText.Contains("Initialization Sequence Completed"))
                {
                    succeeded = true;
                    break;
                }

                if (logText.Contains("Exiting due to fatal error") ||
                    logText.Contains("AUTH_FAILED") ||
                    logText.Contains("Cannot open TUN/TAP") ||
                    logText.Contains("Options error:") ||
                    logText.Contains("TLS Error:") ||
                    logText.Contains("TLS handshake failed") ||
                    logText.Contains("ca md too weak") ||
                    logText.Contains("key too small") ||
                    logText.Contains("Connection refused") ||
                    logText.Contains("Connection timed out") ||
                    logText.Contains("Connection reset") ||
                    logText.Contains("Server poll timeout") ||
                    logText.Contains("Network is unreachable") ||
                    logText.Contains("All TAP-Windows adapters on this system are currently in use") ||
                    logText.Contains("Access is denied"))
                {
                    errorReason = ExtractLastError(logText);
                    break;
                }

                if (!usedInteractiveService && openVpnProcess != null)
                {
                    try
                    {
                        if (openVpnProcess.HasExited && string.IsNullOrEmpty(logText))
                        {
                            errorReason = "OpenVPN exited before creating a log.";
                            break;
                        }
                    }
                    catch { }
                }

                if (usedInteractiveService && string.IsNullOrEmpty(logText) && sw.ElapsedMilliseconds > 18000)
                {
                    errorReason = "OpenVPN GUI did not start OpenVPN within 18s.";
                    break;
                }

                string stage = DescribeLogStage(logText, usedInteractiveService);
                if (stage != statusHint)
                {
                    statusHint = stage;
                    headerPanel.Invalidate();
                }
            }

            if (cts.IsCancellationRequested) return;

            if (!succeeded)
            {
                try
                {
                    string diagPath = Path.Combine(appDir, "last-connect-error.txt");
                    string diag = "Relay: " + relay.IP + ":" + relay.Port + " (" + relay.Protocol + ")\\r\\nMode: " + (usedInteractiveService ? "Interactive Service" : "Direct runas") + "\\r\\nConfigDir: " + effectiveCfgDir + "\\r\\nGuiRunning: " + IsOpenVpnGuiRunning() + "\\r\\nLog: " + activeLogPath + "\\r\\n\\r\\n" + (string.IsNullOrEmpty(lastLogText) ? "(no log bytes written)" : lastLogText);
                    File.WriteAllText(diagPath, diag, new UTF8Encoding(false));
                    hasErrorLog = true;
                }
                catch { }

                DisconnectCurrent();
                if (lastLogText.Contains("AUTH_FAILED") && !retryWithAuth)
                {
                    await ConnectToRelayAsync(relay, true);
                    return;
                }
                if (lastLogText.Contains("Server poll timeout") && relay.Protocol == "udp")
                {
                    statusHint = "UDP port " + relay.Port + " didn't reply — pick a TCP relay instead.";
                }
                else if (lastLogText.Contains("AUTH_FAILED"))
                {
                    statusHint = !string.IsNullOrEmpty(errorReason)
                        ? ("Auth failed: " + errorReason)
                        : "Auth failed — click Open log or try another TCP relay.";
                }
                else if (!string.IsNullOrEmpty(errorReason))
                {
                    statusHint = errorReason;
                }
                else if (string.IsNullOrEmpty(lastLogText) && usedInteractiveService)
                {
                    statusHint = "OpenVPN GUI did not start the profile — check OpenVPN GUI tray.";
                }
                else
                {
                    string lastLine = ExtractLastMeaningfulLine(lastLogText);
                    statusHint = string.IsNullOrEmpty(lastLine)
                        ? "Relay timed out — try the next fastest location."
                        : ("Timed out: " + lastLine);
                }
                headerPanel.Invalidate();
                return;
            }

            // Tunnel is up — flush DNS, give Windows 1.5s to apply routes, and verify real IPv4 exit IP
            hasErrorLog = false;
            FlushDnsCache();
            connectingRelay = null;
            connectedRelay = relay;
            verifiedExitIp = relay.IP;
            headerPanel.Invalidate();
            listPanel.Invalidate();

            await Task.Delay(1500);
            if (cts.IsCancellationRequested || connectedRelay == null) return;

            string newIp = await Task.Run(delegate { return FetchPublicIp(); });
            if (cts.IsCancellationRequested || connectedRelay == null) return;

            if (string.IsNullOrEmpty(newIp) || (!string.IsNullOrEmpty(originalPublicIp) && newIp == originalPublicIp))
            {
                await Task.Delay(2500);
                if (cts.IsCancellationRequested || connectedRelay == null) return;
                FlushDnsCache();
                string retryIp = await Task.Run(delegate { return FetchPublicIp(); });
                if (!string.IsNullOrEmpty(retryIp)) newIp = retryIp;
            }

            if (cts.IsCancellationRequested || connectedRelay == null) return;

            if (!string.IsNullOrEmpty(newIp))
            {
                if (string.IsNullOrEmpty(originalPublicIp) || newIp != originalPublicIp)
                {
                    verifiedExitIp = newIp;
                    ipVerified = true;
                    ipUnchangedWarning = false;
                    ipCheckTimedOut = false;
                }
                else
                {
                    verifiedExitIp = newIp;
                    ipVerified = false;
                    ipUnchangedWarning = true;
                    ipCheckTimedOut = false;
                }
            }
            else
            {
                ipVerified = false;
                ipUnchangedWarning = false;
                ipCheckTimedOut = true;
            }
            headerPanel.Invalidate();
        }

        private static string StripLogTimestamp(string line)
        {
            string cleaned = Regex.Replace((line ?? "").Trim(), @"^\\d{4}-\\d{2}-\\d{2}\\s+\\d{2}:\\d{2}:\\d{2}\\s+", "");
            return cleaned.Length > 72 ? cleaned.Substring(0, 72) + "..." : cleaned;
        }

        private static string ExtractLastMeaningfulLine(string logText)
        {
            if (string.IsNullOrEmpty(logText)) return "";
            string[] lines = logText.Split(new[] { '\\r', '\\n' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = lines.Length - 1; i >= 0; i--)
            {
                string l = StripLogTimestamp(lines[i]);
                if (!string.IsNullOrEmpty(l) && !l.StartsWith("NOTE:"))
                {
                    return l;
                }
            }
            return "";
        }

        private static string ExtractLastError(string logText)
        {
            string[] lines = logText.Split(new[] { '\\r', '\\n' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = lines.Length - 1; i >= 0; i--)
            {
                string raw = lines[i];
                if (raw.Contains("error") || raw.Contains("ERROR") || raw.Contains("AUTH_FAILED") || raw.Contains("TAP") ||
                    raw.Contains("TLS") || raw.Contains("Access is denied") || raw.Contains("weak") ||
                    raw.Contains("small") || raw.Contains("refused") || raw.Contains("unreachable") ||
                    raw.Contains("timed out") || raw.Contains("reset") || raw.Contains("poll timeout"))
                {
                    return StripLogTimestamp(raw);
                }
            }
            return "Connection failed. Try another relay.";
        }

        private async Task ResetOpenVpnGuiAsync(string openVpnGui, CancellationToken token)
        {
            if (string.IsNullOrEmpty(openVpnGui) || !IsOpenVpnGuiRunning()) return;
            try
            {
                ProcessStartInfo da = new ProcessStartInfo();
                da.FileName = openVpnGui;
                da.Arguments = "--command disconnect_all";
                da.UseShellExecute = false;
                da.CreateNoWindow = true;
                Process.Start(da);
            }
            catch { }

            await Task.Delay(350);
            if (token.IsCancellationRequested || !IsOpenVpnGuiRunning()) return;

            try
            {
                ProcessStartInfo ex = new ProcessStartInfo();
                ex.FileName = openVpnGui;
                ex.Arguments = "--command exit";
                ex.UseShellExecute = false;
                ex.CreateNoWindow = true;
                Process.Start(ex);
            }
            catch { }

            for (int w = 0; w < 10 && !token.IsCancellationRequested; w++)
            {
                await Task.Delay(160);
                if (!IsOpenVpnGuiRunning()) return;
            }

            // Close any hung user-owned openvpn-gui.exe popup/tray left over from a prior error
            try
            {
                Process[] procs = Process.GetProcessesByName("openvpn-gui");
                foreach (Process p in procs)
                {
                    try { p.Kill(); } catch { }
                    try { p.Dispose(); } catch { }
                }
            }
            catch { }

            await Task.Delay(250);
        }

        private void DisconnectCurrent()
        {
            if (connectCts != null)
            {
                try { connectCts.Cancel(); connectCts.Dispose(); } catch { }
                connectCts = null;
            }

            if (usedInteractiveService)
            {
                try
                {
                    string gui = FindOpenVpnGui();
                    if (gui != null)
                    {
                        ProcessStartInfo di = new ProcessStartInfo();
                        di.FileName = gui;
                        di.Arguments = "--command disconnect_all";
                        di.UseShellExecute = false;
                        di.CreateNoWindow = true;
                        Process.Start(di);
                    }
                }
                catch { }
            }

            if (openVpnProcess != null)
            {
                try { if (!openVpnProcess.HasExited) openVpnProcess.Kill(); } catch { }
                try { openVpnProcess.Dispose(); } catch { }
                openVpnProcess = null;
            }

            // Ensure elevated openvpn.exe closes cleanly if fallback runas mode was used
            try
            {
                if (File.Exists(pidPath))
                {
                    string pidText = File.ReadAllText(pidPath).Trim();
                    int pid = 0;
                    if (int.TryParse(pidText, out pid) && pid > 0)
                    {
                        ProcessStartInfo ki = new ProcessStartInfo();
                        ki.FileName = "taskkill.exe";
                        ki.Arguments = "/F /PID " + pid;
                        ki.UseShellExecute = false;
                        ki.CreateNoWindow = true;
                        Process.Start(ki);
                    }
                    File.Delete(pidPath);
                }
            }
            catch { }

            connectingRelay = null;
            connectedRelay = null;
            ipVerified = false;
            ipUnchangedWarning = false;
            ipCheckTimedOut = false;
            usedInteractiveService = false;
            verifiedExitIp = "";
            FlushDnsCache();
            if (headerPanel != null) headerPanel.Invalidate();
            if (listPanel != null) listPanel.Invalidate();
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct LOCALGROUP_MEMBERS_INFO_0
        {
            public IntPtr lgrmi0_sid;
        }

        [DllImport("netapi32.dll", CharSet = CharSet.Unicode)]
        private static extern int NetLocalGroupAddMembers(
            string servername,
            string groupname,
            int level,
            ref LOCALGROUP_MEMBERS_INFO_0 buf,
            int totalentries
        );

        private static bool HasOpenVpnGuiInstalled()
        {
            string regDir = GetOpenVpnInstallDirFromRegistry();
            string prog64 = Environment.GetEnvironmentVariable("ProgramW6432") ?? "";
            string prog = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string prog86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string[] candidates = new string[]
            {
                !string.IsNullOrEmpty(regDir) ? Path.Combine(regDir, "bin", "openvpn-gui.exe") : "",
                !string.IsNullOrEmpty(prog64) ? Path.Combine(prog64, "OpenVPN", "bin", "openvpn-gui.exe") : "",
                Path.Combine(prog, "OpenVPN", "bin", "openvpn-gui.exe"),
                Path.Combine(prog86, "OpenVPN", "bin", "openvpn-gui.exe")
            };
            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return true;
            }
            return false;
        }

        private static void RunHiddenCommand(string fileName, string arguments, int waitMs)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = fileName;
                psi.Arguments = arguments;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                using (Process p = Process.Start(psi))
                {
                    if (p != null) p.WaitForExit(waitMs);
                }
            }
            catch { }
        }

        private static void RunOneTimeServiceSetup(string sid)
        {
            if (string.IsNullOrEmpty(sid) || !Regex.IsMatch(sid, @"^S-1-5-[0-9-]+$")) return;

            if (!HasOpenVpnGuiInstalled())
            {
                RunHiddenCommand("winget.exe", "install --id OpenVPNTechnologies.OpenVPN --exact --accept-source-agreements --accept-package-agreements", 180000);
            }

            RunHiddenCommand("sc.exe", "config OpenVPNServiceInteractive start= auto", 8000);
            RunHiddenCommand("sc.exe", "start OpenVPNServiceInteractive", 8000);
            Thread.Sleep(600);

            try
            {
                SecurityIdentifier secId = new SecurityIdentifier(sid);
                byte[] sidBytes = new byte[secId.BinaryLength];
                secId.GetBinaryForm(sidBytes, 0);
                IntPtr sidPtr = Marshal.AllocHGlobal(sidBytes.Length);
                try
                {
                    Marshal.Copy(sidBytes, 0, sidPtr, sidBytes.Length);
                    LOCALGROUP_MEMBERS_INFO_0 info = new LOCALGROUP_MEMBERS_INFO_0();
                    info.lgrmi0_sid = sidPtr;
                    NetLocalGroupAddMembers(null, "OpenVPN Administrators", 0, ref info, 1);
                }
                finally
                {
                    Marshal.FreeHGlobal(sidPtr);
                }
            }
            catch { }
        }

        [STAThread]
        static void Main(string[] args)
        {
            if (args != null && args.Length == 2 && args[0] == "--setup-service")
            {
                RunOneTimeServiceSetup(args[1]);
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }

    public class DoubleBufferedPanel : Panel
    {
        public DoubleBufferedPanel()
        {
            DoubleBuffered = true;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
        }
    }
}
`;
}

function buildSetupUiPowerShellScript(): string {
  return `param()
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$appDir = Join-Path $env:LOCALAPPDATA 'MVPN'
New-Item -ItemType Directory -Force -Path $appDir | Out-Null
$csPath = Join-Path $appDir 'MVPN.cs'
$logoPath = Join-Path $appDir 'mvpn-logo.png'
$icoPath = Join-Path $appDir 'mvpn.ico'
$exePath = Join-Path $appDir 'MVPN.exe'
$selfPs1 = $MyInvocation.MyCommand.Path
$cmdSelf = $env:MVPN_SELF

function Get-PayloadBytes([string]$fullText, [string]$startTag, [string]$endTag) {
  if ([string]::IsNullOrEmpty($fullText)) { return $null }
  $i = $fullText.IndexOf($startTag)
  if ($i -lt 0) { return $null }
  $e = $fullText.IndexOf($endTag, $i + $startTag.Length)
  if ($e -lt 0) { return $null }
  $b64 = ($fullText.Substring($i + $startTag.Length, $e - $i - $startTag.Length) -replace '\\s','')
  if ([string]::IsNullOrEmpty($b64)) { return $null }
  return [Convert]::FromBase64String($b64)
}

$form = New-Object System.Windows.Forms.Form
$form.Text = 'MVPN Setup'
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.ClientSize = New-Object System.Drawing.Size(440, 292)
$form.BackColor = [System.Drawing.Color]::FromArgb(0, 74, 88)
$form.TopMost = $true
$form.ShowInTaskbar = $true

$borderColor = [System.Drawing.Color]::FromArgb(62, 138, 152)
$form.Add_Paint({
  param($s, $e)
  $pen = New-Object System.Drawing.Pen($borderColor, 1)
  $e.Graphics.DrawRectangle($pen, 0, 0, $s.Width - 1, $s.Height - 1)
  $pen.Dispose()
  $barBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(0, 56, 67))
  $e.Graphics.FillRectangle($barBrush, 1, 1, $s.Width - 2, 36)
  $barBrush.Dispose()
})

$titleLbl = New-Object System.Windows.Forms.Label
$titleLbl.Text = 'MVPN Setup'
$titleLbl.ForeColor = [System.Drawing.Color]::White
$titleLbl.BackColor = [System.Drawing.Color]::FromArgb(0, 56, 67)
$titleLbl.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 9.5)
$titleLbl.Location = New-Object System.Drawing.Point(16, 9)
$titleLbl.Size = New-Object System.Drawing.Size(260, 20)
$form.Controls.Add($titleLbl)

$logoBox = New-Object System.Windows.Forms.PictureBox
$logoBox.Size = New-Object System.Drawing.Size(58, 58)
$logoBox.Location = New-Object System.Drawing.Point(24, 56)
$logoBox.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Zoom
$logoBox.BackColor = [System.Drawing.Color]::Transparent
$form.Controls.Add($logoBox)

$headLbl = New-Object System.Windows.Forms.Label
$headLbl.Text = 'Installing MVPN'
$headLbl.ForeColor = [System.Drawing.Color]::White
$headLbl.Font = New-Object System.Drawing.Font('Segoe UI', 16, [System.Drawing.FontStyle]::Bold)
$headLbl.Location = New-Object System.Drawing.Point(94, 58)
$headLbl.Size = New-Object System.Drawing.Size(320, 30)
$form.Controls.Add($headLbl)

$subLbl = New-Object System.Windows.Forms.Label
$subLbl.Text = 'Standalone Windows 11 VPN Client'
$subLbl.ForeColor = [System.Drawing.Color]::FromArgb(190, 224, 232)
$subLbl.Font = New-Object System.Drawing.Font('Segoe UI', 9.2)
$subLbl.Location = New-Object System.Drawing.Point(96, 89)
$subLbl.Size = New-Object System.Drawing.Size(320, 20)
$form.Controls.Add($subLbl)

$stepLbl = New-Object System.Windows.Forms.Label
$stepLbl.Text = 'Preparing files...'
$stepLbl.ForeColor = [System.Drawing.Color]::White
$stepLbl.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 9.5)
$stepLbl.Location = New-Object System.Drawing.Point(24, 136)
$stepLbl.Size = New-Object System.Drawing.Size(392, 22)
$form.Controls.Add($stepLbl)

$track = New-Object System.Windows.Forms.Panel
$track.Location = New-Object System.Drawing.Point(24, 162)
$track.Size = New-Object System.Drawing.Size(392, 10)
$track.BackColor = [System.Drawing.Color]::FromArgb(0, 52, 62)
$form.Controls.Add($track)

$fill = New-Object System.Windows.Forms.Panel
$fill.Location = New-Object System.Drawing.Point(0, 0)
$fill.Size = New-Object System.Drawing.Size(28, 10)
$fill.BackColor = [System.Drawing.Color]::FromArgb(146, 227, 240)
$track.Controls.Add($fill)

$detailLbl = New-Object System.Windows.Forms.Label
$detailLbl.Text = ''
$detailLbl.ForeColor = [System.Drawing.Color]::FromArgb(182, 244, 198)
$detailLbl.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
$detailLbl.Location = New-Object System.Drawing.Point(24, 182)
$detailLbl.Size = New-Object System.Drawing.Size(392, 54)
$form.Controls.Add($detailLbl)

$launchBtn = New-Object System.Windows.Forms.Button
$launchBtn.Text = 'Launch MVPN'
$launchBtn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$launchBtn.FlatAppearance.BorderSize = 0
$launchBtn.BackColor = [System.Drawing.Color]::FromArgb(132, 214, 226)
$launchBtn.ForeColor = [System.Drawing.Color]::FromArgb(0, 52, 62)
$launchBtn.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 9)
$launchBtn.Location = New-Object System.Drawing.Point(224, 244)
$launchBtn.Size = New-Object System.Drawing.Size(104, 30)
$launchBtn.Visible = $false
$form.Controls.Add($launchBtn)

$closeBtn = New-Object System.Windows.Forms.Button
$closeBtn.Text = 'Close'
$closeBtn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$closeBtn.FlatAppearance.BorderColor = $borderColor
$closeBtn.BackColor = [System.Drawing.Color]::FromArgb(0, 56, 67)
$closeBtn.ForeColor = [System.Drawing.Color]::White
$closeBtn.Font = New-Object System.Drawing.Font('Segoe UI Semibold', 9)
$closeBtn.Location = New-Object System.Drawing.Point(336, 244)
$closeBtn.Size = New-Object System.Drawing.Size(80, 30)
$closeBtn.Visible = $false
$closeBtn.Add_Click({ $form.Close() })
$form.Controls.Add($closeBtn)

$script:builtOk = $false
$launchBtn.Add_Click({
  if (Test-Path $exePath) { Start-Process -FilePath $exePath -WorkingDirectory $appDir }
  $form.Close()
})

function Set-Progress([int]$pct, [string]$msg, [string]$detail, [System.Drawing.Color]$detailColor) {
  $w = [Math]::Max(8, [int](392 * ($pct / 100.0)))
  $fill.Width = $w
  $stepLbl.Text = $msg
  if ($detail -ne $null) { $detailLbl.Text = $detail }
  if ($detailColor -ne $null) { $detailLbl.ForeColor = $detailColor }
  [System.Windows.Forms.Application]::DoEvents()
}

$mint = [System.Drawing.Color]::FromArgb(182, 244, 198)
$amber = [System.Drawing.Color]::FromArgb(255, 224, 148)
$hasWarning = $false

$form.Add_Shown({
  try {
    Set-Progress 14 'Extracting application files...' '' $mint
    if ([string]::IsNullOrEmpty($cmdSelf) -or -not (Test-Path $cmdSelf)) {
      throw 'Setup launcher path missing. Re-run MVPN-Windows11-Setup.cmd.'
    }
    $bundleText = [IO.File]::ReadAllText($cmdSelf)

    $csBytes = Get-PayloadBytes $bundleText ('::' + 'MVPN_CS_B64' + '::') ('::' + 'MVPN_END_CS' + '::')
    if ($csBytes -eq $null -or $csBytes.Length -lt 1000) {
      throw 'Embedded source payload missing.'
    }
    [IO.File]::WriteAllBytes($csPath, $csBytes)

    Set-Progress 30 'Creating MVPN icon...' '' $mint
    $logoBytes = Get-PayloadBytes $bundleText ('::' + 'MVPN_LOGO_B64' + '::') ('::' + 'MVPN_END_LOGO' + '::')
    if ($logoBytes -ne $null -and $logoBytes.Length -gt 100) {
      [IO.File]::WriteAllBytes($logoPath, $logoBytes)
      $src = [System.Drawing.Image]::FromFile($logoPath)
      $logoBox.Image = New-Object System.Drawing.Bitmap($src)
      $bmp = New-Object System.Drawing.Bitmap(256, 256)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.DrawImage($src, 0, 0, 256, 256)
      $g.Dispose()
      $src.Dispose()
      $ms = New-Object System.IO.MemoryStream
      $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
      $bmp.Dispose()
      $png = $ms.ToArray()
      $ms.Dispose()
      $fs = [IO.File]::Create($icoPath)
      $bw = New-Object System.IO.BinaryWriter($fs)
      $bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]1)
      $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([byte]0)
      $bw.Write([uint16]1); $bw.Write([uint16]32)
      $bw.Write([uint32]$png.Length); $bw.Write([uint32]22); $bw.Write($png)
      $bw.Dispose(); $fs.Dispose()
    }

    Set-Progress 50 'Compiling 64-bit MVPN.exe...' 'Using Windows built-in .NET compiler...' $mint
    $csc = Join-Path $env:WINDIR 'Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
    $plat = '/platform:x64'
    if (-not (Test-Path $csc)) {
      $csc = Join-Path $env:WINDIR 'Microsoft.NET\\Framework\\v4.0.30319\\csc.exe'
      $plat = '/platform:anycpu'
    }
    if (-not (Test-Path $csc)) {
      throw '.NET Framework 4.x compiler not found on this PC.'
    }

    $argList = '/nologo /codepage:65001 /target:winexe ' + $plat + ' /optimize+ '
    if (Test-Path $icoPath) { $argList += '/win32icon:"' + $icoPath + '" ' }
    $argList += '/out:"' + $exePath + '" /reference:System.dll /reference:System.Core.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll /reference:System.Web.Extensions.dll "' + $csPath + '"'

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $csc
    $psi.Arguments = $argList
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $cout = $proc.StandardOutput.ReadToEnd()
    $cerr = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()

    if (-not (Test-Path $exePath)) {
      $errMsg = ($cout + ' ' + $cerr).Trim()
      if ($errMsg.Length -gt 200) { $errMsg = $errMsg.Substring(0, 200) + '...' }
      throw ('Compilation failed: ' + $errMsg)
    }
    $script:builtOk = $true

    New-Item -ItemType Directory -Force -Path (Join-Path $env:USERPROFILE 'OpenVPN\\config') | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $env:USERPROFILE 'OpenVPN\\log') | Out-Null

    Set-Progress 74 'Checking OpenVPN Interactive Service...' 'One-time setup so connecting never asks for admin.' $mint
    $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    if ($sid -notmatch '^S-1-5-[0-9-]+$') { throw 'Unexpected Windows user SID.' }

    $ovpnGui = Join-Path $env:ProgramW6432 'OpenVPN\\bin\\openvpn-gui.exe'
    $ovpnGui2 = Join-Path $env:ProgramFiles 'OpenVPN\\bin\\openvpn-gui.exe'
    $ovpnGui86 = Join-Path \${env:ProgramFiles(x86)} 'OpenVPN\\bin\\openvpn-gui.exe'
    $hasOvpn = (Test-Path $ovpnGui) -or (Test-Path $ovpnGui2) -or (Test-Path $ovpnGui86)
    $svc = Get-Service -Name 'OpenVPNServiceInteractive' -ErrorAction SilentlyContinue
    $inGrp = $false
    try { $inGrp = [bool](Get-LocalGroupMember -Group 'OpenVPN Administrators' -ErrorAction Stop | Where-Object { $_.SID.Value -eq $sid }) } catch { $inGrp = $false }

    if ((-not $hasOvpn) -or ($null -eq $svc) -or ($svc.Status -ne 'Running') -or ($svc.StartType -ne 'Automatic') -or (-not $inGrp)) {
      try {
        Start-Process -FilePath $exePath -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList @('--setup-service', $sid)
      } catch {
        $hasWarning = $true
      }
    }

    $hasOvpn = (Test-Path $ovpnGui) -or (Test-Path $ovpnGui2) -or (Test-Path $ovpnGui86)
    $svc = Get-Service -Name 'OpenVPNServiceInteractive' -ErrorAction SilentlyContinue
    $notes = @()
    if ($hasOvpn) { $notes += '[OK] OpenVPN GUI detected' } else { $notes += '[WARN] OpenVPN GUI missing - install OpenVPN 2.6/2.7'; $hasWarning = $true }
    if ($svc -and $svc.Status -eq 'Running') { $notes += ('[OK] Interactive Service: ' + $svc.Status + ' (' + $svc.StartType + ')') } else { $notes += '[WARN] Interactive Service not running'; $hasWarning = $true }

    Set-Progress 90 'Creating Desktop shortcut...' ($notes -join "\`r\`n") ($(if ($hasWarning) { $amber } else { $mint }))
    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\\MVPN.lnk')
    $sc.TargetPath = $exePath
    $sc.WorkingDirectory = $appDir
    $sc.IconLocation = $exePath + ',0'
    $sc.Save()

    if ($hasWarning) {
      Set-Progress 100 'Installed with a warning' ($notes -join "\`r\`n") $amber
      $headLbl.Text = 'Setup finished'
      $launchBtn.Visible = $true
      $closeBtn.Visible = $true
    } else {
      Set-Progress 100 'Ready - launching MVPN!' ($notes -join "\`r\`n") $mint
      $headLbl.Text = 'MVPN Ready'
      $script:autoTimer = New-Object System.Windows.Forms.Timer
      $script:autoTimer.Interval = 900
      $script:autoTimer.Add_Tick({
        param($sender)
        $sender.Stop()
        Start-Process -FilePath $exePath -WorkingDirectory $appDir
        $form.Close()
      })
      $script:autoTimer.Start()
    }
  } catch {
    Set-Progress 100 'Setup error' ($_.Exception.Message) $amber
    $headLbl.Text = 'Setup failed'
    if ($script:builtOk) { $launchBtn.Visible = $true }
    $closeBtn.Visible = $true
  }
})

try {
  [System.Windows.Forms.Application]::Run($form)
} finally {
  if ($logoBox.Image -ne $null) { $logoBox.Image.Dispose() }
  if ($selfPs1 -and (Test-Path $selfPs1)) { Remove-Item -Force $selfPs1 -ErrorAction SilentlyContinue }
}
`;
}

function wrapBase64(b64: string, width = 240): string[] {
  const out: string[] = [];
  for (let i = 0; i < b64.length; i += width) {
    out.push(b64.slice(i, i + width));
  }
  return out;
}

export function buildGateShiftExeBuilderCmd(): string {
  const csSource = buildGateShiftCSharpSource();
  const csB64 = Buffer.from(csSource, 'utf8').toString('base64');

  const logoPath = path.resolve(__dirname, '../public/assets/aistudio/Build__Logo___1__f13aa236.png');
  const hasLogo = fs.existsSync(logoPath);
  const logoB64 = hasLogo ? fs.readFileSync(logoPath).toString('base64') : '';

  const uiPs1 = buildSetupUiPowerShellScript();
  const uiPs1B64 = Buffer.from(uiPs1, 'utf8').toString('base64');

  // Instant self-extracting launcher: single file read after `exit /b 0` instead of 775 cmd.exe `>> echo` appends
  const lines = [
    '@echo off',
    'setlocal EnableExtensions',
    'set "MVPN_SELF=%~f0"',
    'powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "$t=[IO.File]::ReadAllText($env:MVPN_SELF);$m=\'::\'+\'MVPN_UI_B64\'+\'::\';$n=\'::\'+\'MVPN_END_UI\'+\'::\';$i=$t.IndexOf($m);if($i -lt 0){exit 1};$e=$t.IndexOf($n,$i+$m.Length);if($e -lt 0){exit 1};$b=($t.Substring($i+$m.Length,$e-$i-$m.Length) -replace \'\\s\',\'\');$d=Join-Path $env:LOCALAPPDATA \'MVPN\';New-Item -ItemType Directory -Force -Path $d|Out-Null;$p=Join-Path $d \'mvpn-setup-ui.ps1\';[IO.File]::WriteAllBytes($p,[Convert]::FromBase64String($b));$q=[char]34+$p+[char]34;Start-Process -FilePath \'powershell.exe\' -WindowStyle Hidden -ArgumentList @(\'-NoProfile\',\'-ExecutionPolicy\',\'Bypass\',\'-File\',$q)"',
    'exit /b 0',
    '::MVPN_UI_B64::',
    ...wrapBase64(uiPs1B64, 240),
    '::MVPN_END_UI::',
    '::MVPN_CS_B64::',
    ...wrapBase64(csB64, 240),
    '::MVPN_END_CS::',
  ];

  if (hasLogo) {
    lines.push('::MVPN_LOGO_B64::', ...wrapBase64(logoB64, 240), '::MVPN_END_LOGO::');
  }
  lines.push('');

  return lines.join('\r\n');
}
