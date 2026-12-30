using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core;

internal sealed class ConsultAction
{
    private static readonly Regex Key = new Regex(
        @"\b(?:sk|ghp|gho|ghs|xox[abprs]|glpat)[-_][A-Za-z0-9_-]{16,}|\bAKIA[A-Z0-9]{16}\b|\bAIza[A-Za-z0-9_-]{30,}"
            + @"|\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]+"
            + @"|-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\z)",
        RegexOptions.Singleline | RegexOptions.CultureInvariant
    );
    private const string Findings =
        "List the findings, the most serious first. For each: file and line, what goes wrong and when, and the smallest fix. "
        + "Say what you did not check. When you find nothing, say so.";

    public static readonly IReadOnlyDictionary<string, ConsultAction> All = new Dictionary<string, ConsultAction>
    {
        ["ask"] = new ConsultAction(
            "the question with all it needs to be understood: goal, facts, limits, and the files that matter",
            "Give a direct answer first, then the reasons, then what you are unsure about."
        ),
        ["plan"] = new ConsultAction(
            "the goal, the limits and the whole plan",
            "Say whether the plan is ready. Then list what is missing, what can go wrong, and what is simpler. Propose exact changes to the plan."
        ),
        ["review"] = new ConsultAction(
            "what the code should do and which files and changes to look at. The uncommitted changes are added by themselves",
            Findings
        )
        {
            Changes = true,
        },
        ["final"] = new ConsultAction(
            "the original task, what was changed, and the results of the build and the tests, also the bad ones",
            "Start with ready or not ready. Then go through the task point by point: done, not done, or claimed without proof. " + Findings
        )
        {
            Changes = true,
        },
        ["cause"] = new ConsultAction(
            "what goes wrong, the exact error texts, the code that matters, and what was already tried with what result",
            "List the possible causes, the most likely first. For each: what speaks for it, what against it, and the cheapest test that decides it."
        ),
        ["research"] = new ConsultAction(
            "the question, the versions in use and the limits",
            "Give a recommendation, the alternatives with their weak points, and links to primary sources. Say clearly when you could not look something up."
        )
        {
            Web = true,
        },
    };

    private ConsultAction(string write, string answer)
    {
        Write = write;
        Answer = answer;
    }

    public static ConsultAction Own(string name, string when, string check, bool changes) =>
        new ConsultAction(
            $"the goal, the facts and the code that matter for \"{name}\"",
            $"This is about: {name}. {(check.Length > 0 ? $"Look above all at: {check}\n" : "")}{Findings}"
        )
        {
            Name = name,
            When = when,
            Changes = changes,
        };

    public string? Name { get; private set; }
    public string When { get; private set; } = "";
    public string Write { get; }
    public string Answer { get; }
    public bool Web { get; private set; }
    public bool Changes { get; private set; }

    public string Wrap(string question, ConsultChanges? changes, bool readsFiles = true) => Key.Replace(
        "Another assistant asks you for a second opinion. You only advise: change no files and run nothing that changes something. "
            + (readsFiles
                ? "Check claims in the files of the current folder before you repeat them, and name the files."
                : "You cannot read files. Use only what is written here, and say what you could not check.")
            + $"\n{Answer}\n\n{question}"
            + (changes == null ? "" : $"\n\n{changes.Text}"),
        "[a key was here]"
    );
}
