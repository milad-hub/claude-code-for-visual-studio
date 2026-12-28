using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.ComponentModel.Composition;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.VisualStudio.Imaging.Interop;
using Microsoft.VisualStudio.Language.Intellisense;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Text;
using Microsoft.VisualStudio.Text.Adornments;
using Microsoft.VisualStudio.Text.Editor;
using Microsoft.VisualStudio.Text.Tagging;
using Microsoft.VisualStudio.Utilities;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

[Export(typeof(ISuggestedActionsSourceProvider))]
[Name("Claude Code fix")]
[ContentType("text")]
[SuggestedActionPriority(DefaultOrderings.Lowest)]
internal sealed class FixSuggestionProvider : ISuggestedActionsSourceProvider
{
    private readonly IViewTagAggregatorFactoryService tags;
    private readonly ISuggestedActionCategoryRegistryService categories;

    [ImportingConstructor]
    public FixSuggestionProvider(IViewTagAggregatorFactoryService tags, ISuggestedActionCategoryRegistryService categories)
    {
        this.tags = tags;
        this.categories = categories;
    }

    public ISuggestedActionsSource? CreateSuggestedActionsSource(ITextView textView, ITextBuffer textBuffer) =>
        textBuffer == textView.TextDataModel.DocumentBuffer
        && textView.Roles.Contains(PredefinedTextViewRoles.Document)
        && Selection.Document(textView) is { } document
            ? new FixSuggestions(document, tags.CreateTagAggregator<IErrorTag>(textView), categories)
            : null;
}

internal sealed class FixSuggestions : IAsyncSuggestedActionsSource
{
    private readonly ITextDocument document;
    private readonly ITagAggregator<IErrorTag> tags;
    private readonly ISuggestedActionCategorySet fix;

    public FixSuggestions(ITextDocument document, ITagAggregator<IErrorTag> tags, ISuggestedActionCategoryRegistryService categories)
    {
        this.document = document;
        this.tags = tags;
        fix = categories.CreateSuggestedActionCategorySet(PredefinedSuggestedActionCategoryNames.CodeFix);
        tags.BatchedTagsChanged += Changed;
    }

    public event EventHandler<EventArgs>? SuggestedActionsChanged;

    public async Task<bool> HasSuggestedActionsAsync(
        ISuggestedActionCategorySet requestedActionCategories,
        SnapshotSpan range,
        CancellationToken cancellationToken
    )
    {
        if (!IsWanted(requestedActionCategories)) return false;
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancellationToken);
        return Errors(range).Any();
    }

    public async Task<ISuggestedActionCategorySet?> GetSuggestedActionCategoriesAsync(
        ISuggestedActionCategorySet requestedActionCategories,
        SnapshotSpan range,
        CancellationToken cancellationToken
    ) => await HasSuggestedActionsAsync(requestedActionCategories, range, cancellationToken) ? fix : null;

    public async Task GetSuggestedActionsAsync(
        ISuggestedActionCategorySet requestedActionCategories,
        SnapshotSpan range,
        ImmutableArray<ISuggestedActionSetCollector> suggestedActionSetCollectors,
        CancellationToken cancellationToken
    )
    {
        try
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancellationToken);
            foreach (var set in GetSuggestedActions(requestedActionCategories, range, cancellationToken) ?? Enumerable.Empty<SuggestedActionSet>())
                suggestedActionSetCollectors.Last().Add(set);
        }
        finally
        {
            foreach (var collector in suggestedActionSetCollectors) collector.Complete();
        }
    }

    public IEnumerable<SuggestedActionSet>? GetSuggestedActions(
        ISuggestedActionCategorySet requestedActionCategories,
        SnapshotSpan range,
        CancellationToken cancellationToken
    )
    {
        if (!IsWanted(requestedActionCategories)) return null;
        var errors = Errors(range).ToList();
        if (errors.Count == 0) return null;
        var actions = new[] { new FixWithClaude(document.FilePath, errors) };
        return new[] { new SuggestedActionSet(PredefinedSuggestedActionCategoryNames.CodeFix, actions, null, SuggestedActionSetPriority.None, errors[0].Span) };
    }

    public bool TryGetTelemetryId(out Guid telemetryId)
    {
        telemetryId = Guid.Empty;
        return false;
    }

    public void Dispose()
    {
        tags.BatchedTagsChanged -= Changed;
        tags.Dispose();
    }

    private static bool IsWanted(ISuggestedActionCategorySet categories) => categories.Contains(PredefinedSuggestedActionCategoryNames.CodeFix);

    private void Changed(object sender, BatchedTagsChangedEventArgs e) => SuggestedActionsChanged?.Invoke(this, EventArgs.Empty);

    private IEnumerable<(SnapshotSpan Span, IErrorTag Tag)> Errors(SnapshotSpan range) =>
        from found in tags.GetTags(new SnapshotSpan(range.Start.GetContainingLine().Start, range.End.GetContainingLine().End))
        where found.Tag.ErrorType != PredefinedErrorTypeNames.HintedSuggestion
        from span in found.Span.GetSpans(range.Snapshot)
        select (span, found.Tag);
}

internal sealed class FixWithClaude : ISuggestedAction
{
    private static readonly Guid Icons = new Guid("6A0B4C3E-9D52-4E0A-8C77-2F1D5B7E9A34");
    private readonly string path;
    private readonly IReadOnlyList<(SnapshotSpan Span, IErrorTag Tag)> errors;

    public FixWithClaude(string path, IReadOnlyList<(SnapshotSpan Span, IErrorTag Tag)> errors)
    {
        this.path = path;
        this.errors = errors;
    }

    public string DisplayText => "Fix with Claude Code";
    public ImageMoniker IconMoniker => new ImageMoniker { Guid = Icons, Id = 2 };
    public string IconAutomationText => "Claude Code";
    public string? InputGestureText => null;
    public bool HasActionSets => false;
    public bool HasPreview => false;

    public Task<IEnumerable<SuggestedActionSet>?> GetActionSetsAsync(CancellationToken cancellationToken) =>
        Task.FromResult<IEnumerable<SuggestedActionSet>?>(null);

    public Task<object?> GetPreviewAsync(CancellationToken cancellationToken) => Task.FromResult<object?>(null);

    public void Invoke(CancellationToken cancellationToken)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        ClaudeCodePackage.Loaded()?.FixErrors(errors.Select(Row).ToList());
    }

    public bool TryGetTelemetryId(out Guid telemetryId)
    {
        telemetryId = Guid.Empty;
        return false;
    }

    public void Dispose()
    {
    }

    private ErrorRow Row((SnapshotSpan Span, IErrorTag Tag) error)
    {
        var line = error.Span.Start.GetContainingLine();
        return new ErrorRow
        {
            Severity = error.Tag.ErrorType == PredefinedErrorTypeNames.Warning ? ErrorSeverity.Warning : ErrorSeverity.Error,
            Text = Words(error.Tag.ToolTipContent),
            File = path,
            Line = line.LineNumber + 1,
            Column = error.Span.Start.Position - line.Start.Position + 1,
        };
    }

    private static string Words(object? content) => content switch
    {
        string text => text,
        ClassifiedTextElement text => string.Concat(text.Runs.Select(run => run.Text)),
        ContainerElement parts => string.Join(" ", parts.Elements.Select(Words).Where(text => text.Length > 0)),
        _ => "",
    };
}
