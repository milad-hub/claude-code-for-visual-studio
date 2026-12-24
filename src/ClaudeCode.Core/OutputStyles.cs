using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core
{
    public static class OutputStyles
    {
        private static readonly string[] BuiltIn = { "default", "proactive", "concise", "explanatory", "learning" };
        private static readonly JsonSerializerOptions Plain = new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

        public static void Create(string folder, string name, string description, string instructions, bool keepCoding)
        {
            if (name.Length == 0 || name.Length > 60 || name.Any(char.IsControl)) throw new ArgumentException("Give the style a name of up to 60 characters.");
            if (BuiltIn.Contains(name.ToLowerInvariant())) throw new ArgumentException($"{name} is a built-in style. Choose another name.");
            if (description.Length > 300 || description.Any(char.IsControl)) throw new ArgumentException("The description must be one line of up to 300 characters.");
            if (string.IsNullOrWhiteSpace(instructions)) throw new ArgumentException("Write the instructions for the style.");
            var slug = Regex.Replace(name.ToLowerInvariant(), @"[^\p{L}\p{Nd}]+", "-").Trim('-');
            if (slug.Length == 0) throw new ArgumentException("The name needs a letter or a number.");
            var file = Path.Combine(folder, $"style-{slug}.md");
            var text = new StringBuilder("---\n").Append("name: ").Append(Quoted(name)).Append('\n');
            if (description.Length > 0) text.Append("description: ").Append(Quoted(description)).Append('\n');
            if (keepCoding) text.Append("keep-coding-instructions: true\n");
            text.Append("---\n\n").Append(instructions.Replace("\r\n", "\n").Trim()).Append('\n');
            Directory.CreateDirectory(folder);
            if (File.Exists(file)) throw new IOException($"{file} already exists. Choose another name.");
            using (var stream = new FileStream(file, FileMode.CreateNew))
            using (var writer = new StreamWriter(stream, new UTF8Encoding(false)))
                writer.Write(text.ToString());
        }

        private static string Quoted(string text) => JsonSerializer.Serialize(text, Plain);
    }
}
