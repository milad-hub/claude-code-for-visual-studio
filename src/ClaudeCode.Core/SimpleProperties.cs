using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Text;

namespace ClaudeCode.Core
{
    public sealed class SimpleProperties : IDisposable
    {
        private const int MaxBases = 20;
        private const byte LoadThis = 0x02;
        private const byte LoadField = 0x7B;
        private const byte Return = 0x2A;
        private const int GetterLength = 7;
        private readonly List<PEReader> files = new List<PEReader>();
        private readonly Dictionary<string, List<(PEReader File, MetadataReader Data, TypeDefinition Type)>> types = new Dictionary<string, List<(PEReader, MetadataReader, TypeDefinition)>>();

        public SimpleProperties(IEnumerable<string> modules)
        {
            foreach (var module in modules.Distinct(StringComparer.OrdinalIgnoreCase)) Add(module);
        }

        public bool Has(string type, string property)
        {
            var name = Plain(type);
            for (var i = 0; i < MaxBases && name != null && types.TryGetValue(name, out var found); i++)
            {
                try
                {
                    var getters = found.Select(t => ReadsAField(t.File, t.Data, t.Type, property)).ToList();
                    if (getters.Any(g => g != null)) return getters.All(g => g == true);
                    var bases = found.Select(t => NameOf(t.Data, t.Type.BaseType)).Distinct().ToList();
                    name = bases.Count == 1 ? bases[0] : null;
                }
                catch (Exception error) when (error is BadImageFormatException || error is IOException)
                {
                    return false;
                }
            }
            return false;
        }

        public void Dispose()
        {
            foreach (var file in files) file.Dispose();
        }

        internal static string Plain(string type)
        {
            var open = type.EndsWith("}", StringComparison.Ordinal) ? type.LastIndexOf('{') : -1;
            var name = open < 0 ? type : type.Substring(open + 1, type.Length - open - 2);
            var plain = new StringBuilder();
            var depth = 0;
            foreach (var letter in name)
            {
                if (letter == '<') depth++;
                else if (letter == '>') depth--;
                else if (depth == 0) plain.Append(letter);
            }
            return plain.ToString();
        }

        private void Add(string module)
        {
            PEReader? file = null;
            try
            {
                file = new PEReader(new FileStream(module, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete));
                if (file.HasMetadata)
                {
                    var data = file.GetMetadataReader();
                    foreach (var handle in data.TypeDefinitions)
                    {
                        var name = NameOf(data, handle)!;
                        if (!types.TryGetValue(name, out var same)) types[name] = same = new List<(PEReader, MetadataReader, TypeDefinition)>(1);
                        same.Add((file, data, data.GetTypeDefinition(handle)));
                    }
                }
                files.Add(file);
            }
            catch (Exception error) when (error is BadImageFormatException || error is IOException || error is UnauthorizedAccessException || error is ArgumentException || error is NotSupportedException)
            {
                if (file != null) files.Add(file);
            }
        }

        private static bool? ReadsAField(PEReader file, MetadataReader data, TypeDefinition type, string property)
        {
            foreach (var handle in type.GetProperties())
            {
                var found = data.GetPropertyDefinition(handle);
                if (!data.StringComparer.Equals(found.Name, property)) continue;
                var getter = found.GetAccessors().Getter;
                if (getter.IsNil) return false;
                var place = data.GetMethodDefinition(getter).RelativeVirtualAddress;
                var code = place == 0 ? null : file.GetMethodBody(place).GetILBytes();
                return code != null && code.Length == GetterLength && code[0] == LoadThis && code[1] == LoadField && code[GetterLength - 1] == Return;
            }
            return null;
        }

        private static string? NameOf(MetadataReader data, EntityHandle handle)
        {
            if (handle.IsNil) return null;
            switch (handle.Kind)
            {
                case HandleKind.TypeDefinition:
                    var type = data.GetTypeDefinition((TypeDefinitionHandle)handle);
                    var outer = type.GetDeclaringType();
                    return Joined(outer.IsNil ? data.GetString(type.Namespace) : NameOf(data, outer)!, data.GetString(type.Name));
                case HandleKind.TypeReference:
                    var other = data.GetTypeReference((TypeReferenceHandle)handle);
                    return Joined(other.ResolutionScope.Kind == HandleKind.TypeReference ? NameOf(data, other.ResolutionScope)! : data.GetString(other.Namespace), data.GetString(other.Name));
                case HandleKind.TypeSpecification:
                    var signature = data.GetBlobReader(data.GetTypeSpecification((TypeSpecificationHandle)handle).Signature);
                    if (signature.ReadSignatureTypeCode() != SignatureTypeCode.GenericTypeInstance) return null;
                    signature.ReadByte();
                    return NameOf(data, signature.ReadTypeHandle());
                default:
                    return null;
            }
        }

        private static string Joined(string outer, string name)
        {
            var arity = name.IndexOf('`');
            var plain = arity < 0 ? name : name.Substring(0, arity);
            return outer.Length == 0 ? plain : outer + "." + plain;
        }
    }
}
