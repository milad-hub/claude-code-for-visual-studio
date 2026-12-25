using System;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using Microsoft.VisualStudio.Imaging.Interop;
using Microsoft.VisualStudio.Shell;

namespace ClaudeCode.VisualStudio
{
    [Guid("4C1D7C7E-0D56-4E0B-8B57-3E7B5B2F6A11")]
    public sealed class ChatWindow : ToolWindowPane
    {
        private const string TabTitle = "Claude Code";
        private readonly ChatView view;

        public ChatWindow() : base(null)
        {
            Caption = TabTitle;
            BitmapImageMoniker = new ImageMoniker { Guid = new Guid("6A0B4C3E-9D52-4E0A-8C77-2F1D5B7E9A34"), Id = 1 };
            Content = view = new ChatView();
        }

        public int LastUse => view.LastUse;

        public void FocusInput() => view.FocusInput();

        public void Ask(JsonObject message) => view.Ask(message);

        protected override void Dispose(bool disposing)
        {
            if (disposing) view.Dispose();
            base.Dispose(disposing);
        }
    }
}
