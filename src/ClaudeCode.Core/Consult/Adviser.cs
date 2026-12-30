using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public sealed class AdviserQuestion
{
    public AdviserQuestion(string text, string folder)
    {
        Text = text;
        Folder = folder;
    }

    public string Text { get; }
    public string Folder { get; }
    public string? Model { get; set; }
    public string? Effort { get; set; }
    public bool Web { get; set; }
    internal IReadOnlyList<string> PictureFiles { get; set; } = Array.Empty<string>();
    public IReadOnlyCollection<ImageAttachment> Pictures { get; set; } = Array.Empty<ImageAttachment>();
}

public sealed class AdviserModel
{
    public AdviserModel(string id, string name, IReadOnlyList<string>? efforts)
    {
        Id = id;
        Name = name;
        Efforts = efforts;
    }

    public string Id { get; }
    public string Name { get; }
    public IReadOnlyList<string>? Efforts { get; }
}

public abstract class Adviser
{
    protected internal const string NoPictures = "It cannot take pictures, so it was asked without them";
    protected const string CutOff = "\n\n(The answer was cut off here, because the model reached its length limit.)";

    protected Adviser(string id, string name, string about)
    {
        Id = id;
        Name = name;
        About = about;
    }

    public string Id { get; }
    public string Name { get; }
    public string About { get; }

    public virtual bool ReadsFiles => true;

    public virtual bool SeesPictures => true;

    public abstract bool IsInstalled { get; }

    public abstract IReadOnlyList<AdviserModel> Models(string folder, string? chosen = null);

    public abstract Task<string> AskAsync(AdviserQuestion question, Action<string> did, Action<string> said, CancellationToken cancel);

    internal JsonObject Look() => new JsonObject { ["id"] = Id, ["name"] = Name, ["about"] = About, ["installed"] = IsInstalled };

    internal JsonObject ListModels(string folder, string? chosen = null)
    {
        var answer = new JsonObject { ["kind"] = "adviserModels", ["provider"] = Id };
        try
        {
            var models = new JsonArray();
            foreach (var model in Models(folder, chosen))
            {
                var item = new JsonObject { ["id"] = model.Id, ["name"] = model.Name };
                if (model.Efforts != null) item["efforts"] = JsonFields.ListOf(model.Efforts.Select(effort => (JsonNode?)effort));
                models.Add(item);
            }
            answer["models"] = models;
        }
        catch (Exception error) when (BackgroundWork.IsExpected(error))
        {
            var problem = AdviserProblem.Of(Name, error.Message);
            answer["problem"] = problem.Text;
            if (problem.Detail.Length > 0) answer["detail"] = problem.Detail;
        }
        return answer;
    }
}
