using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core;

public sealed class OwnAdviser
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Type { get; set; } = "";
    public string Place { get; set; } = "";
    public string? Key { get; set; }
}

public sealed class OwnAdvisers
{
    public const string Server = "server";
    public const string Command = "command";
    public const string Acp = "acp";
    private const int Most = 20;
    private const int LongestName = 40;
    private const int LongestPlace = 1000;
    private static readonly Regex Known = new Regex(@"\Aown-[a-z0-9-]{1,40}\z", RegexOptions.CultureInvariant);
    private static readonly Regex Variable = new Regex(@"\A[A-Za-z_][A-Za-z0-9_]{0,99}\z", RegexOptions.CultureInvariant);
    private static readonly Regex Parts = new Regex(@"\A\s*(?:""(?<exe>[^""]+)""|(?<exe>\S+))\s*(?<rest>.*)\z", RegexOptions.CultureInvariant);
    private static readonly JsonSerializerOptions Format = new JsonSerializerOptions(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = true,
    };
    private readonly string file;

    public OwnAdvisers(string? file = null) =>
        this.file = file
            ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClaudeCodeUnofficial", "own-advisers.json");

    public IReadOnlyList<OwnAdviser> Read()
    {
        if (!File.Exists(file)) return Array.Empty<OwnAdviser>();
        try
        {
            var all = JsonSerializer.Deserialize<OwnAdviser?[]>(File.ReadAllText(file), Format) ?? Array.Empty<OwnAdviser?>();
            return all.OfType<OwnAdviser>().Where(own => Problem(own) == null).Take(Most).ToArray();
        }
        catch (JsonException error)
        {
            throw new IOException($"{file} is not valid JSON. Repair or delete it. {error.Message}", error);
        }
    }

    public IReadOnlyList<OwnAdviser> List()
    {
        try
        {
            return Read();
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return Array.Empty<OwnAdviser>();
        }
    }

    public void Save(IReadOnlyList<OwnAdviser> all)
    {
        if (all.Count > Most) throw new ArgumentException($"There is room for {Most} of your own.");
        var tidy = all.Select(Tidy).ToArray();
        if (tidy.Select(Problem).FirstOrDefault(problem => problem != null) is { } wrong) throw new ArgumentException(wrong);
        if (tidy.Select(own => own.Id).Distinct().Count() != tidy.Length) throw new ArgumentException("Two of your own have the same id.");
        Read();
        ClaudeSettings.Write(file, File.Exists(file) ? File.ReadAllText(file) : null, JsonSerializer.Serialize(tidy, Format) + "\n");
    }

    public static Adviser Made(OwnAdviser own)
    {
        var tidy = Tidy(own);
        return Problem(tidy) is { } wrong ? throw new ArgumentException(wrong) : Adviser(tidy);
    }

    private static Adviser Adviser(OwnAdviser own)
    {
        if (own.Type == Server) return new ServerAdviser(own.Id, own.Name, Address(own.Place)!, own.Key, true);
        var parts = Parts.Match(own.Place);
        string executable = parts.Groups["exe"].Value, arguments = parts.Groups["rest"].Value;
        return own.Type == Acp
            ? new AcpAdviser(own.Id, own.Name, arguments, () => CommandAdviser.Locate(executable))
            : (Adviser)new CommandAdviser(own.Id, own.Name, executable, arguments);
    }

    private static OwnAdviser Tidy(OwnAdviser own) => new OwnAdviser
    {
        Id = own.Id,
        Name = own.Name.Trim(),
        Type = own.Type,
        Place = own.Place.Trim(),
        Key = own.Type == Server && own.Key?.Trim() is { Length: > 0 } key ? key : null,
    };

    private static string? Problem(OwnAdviser own)
    {
        if (!Known.IsMatch(own.Id)) return "Unexpected id.";
        if (string.IsNullOrWhiteSpace(own.Name) || own.Name.Length > LongestName || own.Name.Any(char.IsControl))
            return $"Give it a name of up to {LongestName} characters.";
        if (own.Place.Length > LongestPlace || own.Place.Any(char.IsControl)) return "The address or command is too long or has unexpected characters.";
        if (own.Key != null && !Variable.IsMatch(own.Key)) return "Write the name of an environment variable, not the key itself.";
        return own.Type switch
        {
            Server => Address(own.Place) == null ? "Write an address like http://localhost:8080/v1. Outside this computer it must start with https." : null,
            Command or Acp => Parts.IsMatch(own.Place) ? null : "Write the command that starts it.",
            _ => "Unexpected type.",
        };
    }

    private static Uri? Address(string place)
    {
        if (!Uri.TryCreate(place.TrimEnd('/') + "/", UriKind.Absolute, out var address)) return null;
        var safe = address.Scheme == Uri.UriSchemeHttps || (address.Scheme == Uri.UriSchemeHttp && address.IsLoopback);
        if (!safe || address.UserInfo.Length > 0 || address.Query.Length > 0 || address.Fragment.Length > 0) return null;
        return address.AbsolutePath == "/" ? new Uri(address, "v1/") : address;
    }
}
