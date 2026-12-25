using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.Shell.TableControl;
using Microsoft.VisualStudio.Shell.TableManager;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio
{
    internal static class ErrorList
    {
        private const int Tries = 6;
        private const int Pause = 500;

        public static async Task<IReadOnlyList<ErrorRow>> ReadAsync(Action check, CancellationToken cancel)
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
            if (!(Package.GetGlobalService(typeof(SVsErrorList)) is IErrorList list)) throw new InvalidOperationException("The Error List is not available.");
            check();
            var update = await list.TableControl.ForceUpdateAsync();
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
            check();
            return update.AllEntries.Where(entry => !IsSuppressed(entry)).Select(Row).ToList();
        }

        public static async Task<IReadOnlyList<ErrorRow>> ReadSettledAsync(Action check, CancellationToken cancel)
        {
            var rows = await ReadAsync(check, cancel);
            for (var i = 0; i < Tries; i++)
            {
                await Task.Delay(Pause, cancel);
                var before = rows.Count;
                rows = await ReadAsync(check, cancel);
                if (i > 0 && rows.Count == before) break;
            }
            return rows;
        }

        public static bool HasSelection
        {
            get
            {
                ThreadHelper.ThrowIfNotOnUIThread();
                return Selected().Any();
            }
        }

        public static JsonObject Picked()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return ErrorReport.Picked(Selected().Select(Row).ToList(), File.Exists);
        }

        private static IEnumerable<ITableEntryHandle> Selected()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return (Package.GetGlobalService(typeof(SVsErrorList)) as IErrorList)?.TableControl.SelectedEntries ?? Enumerable.Empty<ITableEntryHandle>();
        }

        private static ErrorRow Row(ITableEntryHandle entry) => new ErrorRow
        {
            Severity = entry.TryGetValue(StandardTableKeyNames.ErrorSeverity, out var severity) ? Severity(severity) : ErrorSeverity.Message,
            Code = Text(entry, StandardTableKeyNames.ErrorCode),
            Text = Text(entry, StandardTableKeyNames.FullText) is { Length: > 0 } full ? full : Text(entry, StandardTableKeyNames.Text),
            Project = Text(entry, StandardTableKeyNames.ProjectName),
            File = Text(entry, StandardTableKeyNames.DocumentName),
            Line = Position(entry, StandardTableKeyNames.Line),
            Column = Position(entry, StandardTableKeyNames.Column),
        };

        private static ErrorSeverity Severity(object value) =>
            (__VSERRORCATEGORY)Convert.ToInt32(value) == __VSERRORCATEGORY.EC_ERROR ? ErrorSeverity.Error
            : (__VSERRORCATEGORY)Convert.ToInt32(value) == __VSERRORCATEGORY.EC_WARNING ? ErrorSeverity.Warning
            : ErrorSeverity.Message;

        private static bool IsSuppressed(ITableEntryHandle entry) =>
            entry.TryGetValue(StandardTableKeyNames.SuppressionState, out var state) && state is SuppressionState.Suppressed;

        private static string Text(ITableEntryHandle entry, string key) => entry.TryGetValue(key, out var value) && value is string text ? text : "";

        private static int Position(ITableEntryHandle entry, string key) => entry.TryGetValue(key, out var value) && value is int number ? number + 1 : 0;
    }
}
