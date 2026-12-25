using System;
using System.Collections.Generic;
using System.ComponentModel.Composition;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Debugger.UI;
using Microsoft.VisualStudio.Debugger.UI.Interfaces;
using Microsoft.VisualStudio.Imaging.Interop;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.Text.Editor;

namespace Microsoft.VisualStudio.Debugger.UI
{
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("CCA335E9-00C2-47E4-B20F-7259D550A4F0"), TypeIdentifier]
    public interface IExceptionHelperLinkIconProvider
    {
        ImageMoniker IconMoniker { get; }
    }
}

namespace ClaudeCode.VisualStudio
{
    [Export(typeof(IExceptionHelperLinkProvider))]
    internal sealed class ExceptionLinkProvider : IExceptionHelperLinkProvider
    {
        public IExceptionHelperLink GenerateLinkForException(IExceptionInfo exceptionInfo) => new ExceptionLink(exceptionInfo);
    }

    internal sealed class ExceptionLink : IExceptionHelperLink, IExceptionHelperLinkIconProvider
    {
        private const string Label = "Ask Claude Code";
        private const string Layer = "ExceptionHelper";
        private static readonly Guid Icons = new Guid("6A0B4C3E-9D52-4E0A-8C77-2F1D5B7E9A34");
        private readonly IExceptionInfo info;

        public ExceptionLink(IExceptionInfo info) => this.info = info;

        public string DisplayName
        {
            get
            {
                _ = Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(Dress));
                return Label;
            }
        }

        public string ToolTip => "Sends the type of the exception, the line and the call stack. The message and the variables stay here.";

        public float Order => float.MinValue;

        public ImageMoniker IconMoniker => new ImageMoniker { Guid = Icons, Id = 2 };

        public void OnClick()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            try
            {
                var question = DebuggerWatch.Crash(info.ExceptionEvent, info.StackFrame);
                var id = new Guid(ClaudeCodePackage.PackageGuid);
                if (Package.GetGlobalService(typeof(SVsShell)) is IVsShell shell && ErrorHandler.Succeeded(shell.LoadPackage(ref id, out var package))) ((ClaudeCodePackage)package).Ask(question);
            }
            catch (COMException error)
            {
                (Package.GetGlobalService(typeof(SVsStatusbar)) as IVsStatusbar)?.SetText($"The exception could not be read. {error.Message}");
            }
        }

        private static void Dress()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (SystemParameters.HighContrast || !(Selection.View() is IWpfTextView view)) return;
            try
            {
                foreach (var shown in view.GetAdornmentLayer(Layer).Elements)
                    if (Inside(shown.Adornment).OfType<Button>().FirstOrDefault(b => AutomationProperties.GetName(b) == Label) is { } button && !(button.Style is OrangeStyle)) button.Style = new OrangeStyle(button.Style);
            }
            catch (ArgumentException)
            {
            }
        }

        private static IEnumerable<DependencyObject> Inside(DependencyObject from)
        {
            yield return from;
            for (var i = 0; i < VisualTreeHelper.GetChildrenCount(from); i++)
                foreach (var found in Inside(VisualTreeHelper.GetChild(from, i))) yield return found;
        }

        private sealed class OrangeStyle : Style
        {
            private static readonly Brush Text = Colored(0x1F, 0x1E, 0x1D);

            public OrangeStyle(Style? before) : base(typeof(Button), before)
            {
                Fill(Setters, Colored(0xDE, 0x7A, 0x50));
                Setters.Add(new Setter(Control.ForegroundProperty, Text));
                When(UIElement.IsMouseOverProperty, Colored(0xE8, 0x93, 0x6E));
                When(ButtonBase.IsPressedProperty, Colored(0xCF, 0x6C, 0x43));
            }

            private void When(DependencyProperty state, Brush fill)
            {
                var trigger = new Trigger { Property = state, Value = true };
                Fill(trigger.Setters, fill);
                trigger.Setters.Add(new Setter(Control.ForegroundProperty, Text));
                Triggers.Add(trigger);
            }

            private static void Fill(SetterBaseCollection setters, Brush fill)
            {
                setters.Add(new Setter(Control.BackgroundProperty, fill));
                setters.Add(new Setter(Control.BorderBrushProperty, fill));
            }

            private static Brush Colored(byte red, byte green, byte blue)
            {
                var brush = new SolidColorBrush(Color.FromRgb(red, green, blue));
                brush.Freeze();
                return brush;
            }
        }
    }
}
