using System.Runtime.InteropServices;
using Microsoft.VisualStudio.Imaging;
using Microsoft.VisualStudio.Shell;

namespace Parley.VisualStudio
{
    [Guid("4C1D7C7E-0D56-4E0B-8B57-3E7B5B2F6A11")]
    public sealed class ChatWindow : ToolWindowPane
    {
        private const string DefaultCaption = "Parley";
        private const int MaxCaption = 40;
        private readonly ChatView view;

        public ChatWindow() : base(null)
        {
            Caption = DefaultCaption;
            BitmapImageMoniker = KnownMonikers.Comment;
            Content = view = new ChatView(title => Caption = title.Length == 0 ? DefaultCaption : title.Length > MaxCaption ? title.Substring(0, MaxCaption) + "…" : title);
        }

        public void FocusInput() => view.FocusInput();

        protected override void Dispose(bool disposing)
        {
            if (disposing) view.Dispose();
            base.Dispose(disposing);
        }
    }
}
