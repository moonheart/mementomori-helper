using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ConsoleApp1;

/// <summary>
/// Pure C# (zero external dependency) converter from AssetStudioModCLI AnimationClip text dumps
/// to Live2D Cubism 3 .motion3.json files, matching target Parameters/Parts via model.cdi3.json CRC32 hashes.
/// </summary>
public static class Live2dMotionConverter
{
    private static readonly uint[] Crc32Table = BuildCrc32Table();

    private static uint[] BuildCrc32Table()
    {
        const uint poly = 0xEDB88320u;
        var table = new uint[256];
        for (uint i = 0; i < 256; i++)
        {
            uint c = i;
            for (int j = 0; j < 8; j++)
            {
                c = (c & 1) != 0 ? (poly ^ (c >> 1)) : (c >> 1);
            }
            table[i] = c;
        }
        return table;
    }

    public static uint ComputeCrc32(string text)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        uint crc = 0xFFFFFFFFu;
        foreach (var b in bytes)
        {
            crc = Crc32Table[(crc ^ b) & 0xFF] ^ (crc >> 8);
        }
        return crc ^ 0xFFFFFFFFu;
    }

    private readonly record struct TargetInfo(string Target, string Id);
    private readonly record struct Keyframe(float Time, float Value, float C0, float C1, float C2, bool HasCubic);

    private sealed class ParsedClip
    {
        public string Name { get; set; } = string.Empty;
        public float SampleRate { get; set; } = 60f;
        public float StartTime { get; set; }
        public float StopTime { get; set; }
        public List<uint> StreamedData { get; } = [];
        public int StreamedCurveCount { get; set; }
        public int DenseFrameCount { get; set; }
        public int DenseCurveCount { get; set; }
        public float DenseSampleRate { get; set; } = 60f;
        public float DenseBeginTime { get; set; }
        public List<float> DenseSamples { get; } = [];
        public List<float> ConstantData { get; } = [];
        public List<uint> BindingPaths { get; } = [];
    }

    private sealed class Motion3File
    {
        public int Version { get; set; } = 3;
        public Motion3Meta Meta { get; set; } = new();
        public List<Motion3Curve> Curves { get; set; } = [];
    }

    private sealed class Motion3Meta
    {
        public float Duration { get; set; }
        public float Fps { get; set; }
        public bool Loop { get; set; } = true;
        public bool AreBeziersRestricted { get; set; } = true;
        public int CurveCount { get; set; }
        public int TotalSegmentCount { get; set; }
        public int TotalPointCount { get; set; }
        public int UserDataCount { get; set; }
        public int TotalUserDataSize { get; set; }
    }

    private sealed class Motion3Curve
    {
        public string Target { get; set; } = "Parameter";
        public string Id { get; set; } = string.Empty;
        public List<float> Segments { get; set; } = [];
    }

    private static readonly UTF8Encoding Utf8NoBom = new(false);

    private static readonly JsonSerializerOptions WriteJsonOptions = new()
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
    };

    /// <summary>
    /// Converts all AnimationClip dumps for every Live2D model directory under <paramref name="live2dOutputRoot"/>
    /// and updates each model's model.model3.json with FileReferences.Motions.
    /// </summary>
    public static int ConvertAllInDirectory(string dumpRoot, string live2dOutputRoot, Action<string>? log = null)
    {
        if (!Directory.Exists(live2dOutputRoot) || !Directory.Exists(dumpRoot))
            return 0;

        int totalMotions = 0;
        var modelFiles = Directory.GetFiles(live2dOutputRoot, "*.model3.json", SearchOption.AllDirectories);
        foreach (var model3Path in modelFiles)
        {
            var modelDir = Path.GetDirectoryName(model3Path)!;
            var cdiPath = Directory.GetFiles(modelDir, "*.cdi3.json").FirstOrDefault();
            if (cdiPath == null)
            {
                log?.Invoke($"Skip {model3Path}: missing .cdi3.json");
                continue;
            }

            // Expected layout: .../Characters/CHR_XXXXXX/model/model.model3.json
            var charDir = Path.GetDirectoryName(modelDir);
            if (charDir == null)
                continue;
            var chrId = Path.GetFileName(charDir);

            // Find matching motion dump directory under dumpRoot
            var motionDumpDir = Directory.GetDirectories(dumpRoot, "motion", SearchOption.AllDirectories)
                .FirstOrDefault(d => string.Equals(
                    Path.GetFileName(Path.GetDirectoryName(d)),
                    chrId,
                    StringComparison.OrdinalIgnoreCase));

            if (motionDumpDir == null)
                continue;

            int count = ConvertModelMotions(model3Path, cdiPath, motionDumpDir, log);
            totalMotions += count;
        }

        return totalMotions;
    }

    /// <summary>
    /// Converts all *.txt AnimationClip dumps in <paramref name="motionDumpDir"/> into <c>motions/*.motion3.json</c>
    /// next to <paramref name="model3Path"/>, and registers them in <paramref name="model3Path"/>.
    /// </summary>
    public static int ConvertModelMotions(string model3Path, string cdiPath, string motionDumpDir, Action<string>? log = null)
    {
        var hashMap = BuildTargetHashMap(cdiPath);
        if (hashMap.Count == 0)
            return 0;

        var modelDir = Path.GetDirectoryName(model3Path)!;
        var motionsOutDir = Path.Combine(modelDir, "motions");
        Directory.CreateDirectory(motionsOutDir);

        var motionEntries = new SortedDictionary<string, List<Dictionary<string, string>>>(StringComparer.Ordinal);
        int converted = 0;

        foreach (var dumpFile in Directory.GetFiles(motionDumpDir, "*.txt").OrderBy(p => p, StringComparer.Ordinal))
        {
            var clip = ParseAnimationClipDump(dumpFile);
            if (clip == null || string.IsNullOrWhiteSpace(clip.Name))
                continue;

            var motion = BuildMotion3(clip, hashMap);
            if (motion == null || motion.Curves.Count == 0)
                continue;

            var outFileName = $"{clip.Name}.anim.motion3.json";
            var outPath = Path.Combine(motionsOutDir, outFileName);
            File.WriteAllText(outPath, JsonSerializer.Serialize(motion, WriteJsonOptions), Utf8NoBom);

            var groupKey = $"{clip.Name}.anim";
            motionEntries[groupKey] =
            [
                new Dictionary<string, string> { ["File"] = $"motions/{outFileName}" }
            ];
            converted++;
        }

        if (converted > 0)
        {
            PatchModel3Json(model3Path, motionEntries);
            log?.Invoke($"Converted {converted} motion(s) for {Path.GetFileName(model3Path)}");
        }

        return converted;
    }

    private static Dictionary<uint, TargetInfo> BuildTargetHashMap(string cdiPath)
    {
        var map = new Dictionary<uint, TargetInfo>();
        using var doc = JsonDocument.Parse(File.ReadAllText(cdiPath, Encoding.UTF8));

        if (doc.RootElement.TryGetProperty("Parameters", out var parameters) && parameters.ValueKind == JsonValueKind.Array)
        {
            foreach (var p in parameters.EnumerateArray())
            {
                if (p.TryGetProperty("Id", out var idEl) && idEl.GetString() is { Length: > 0 } id)
                {
                    map[ComputeCrc32($"Parameters/{id}")] = new TargetInfo("Parameter", id);
                }
            }
        }

        if (doc.RootElement.TryGetProperty("Parts", out var parts) && parts.ValueKind == JsonValueKind.Array)
        {
            foreach (var p in parts.EnumerateArray())
            {
                if (p.TryGetProperty("Id", out var idEl) && idEl.GetString() is { Length: > 0 } id)
                {
                    map[ComputeCrc32($"Parts/{id}")] = new TargetInfo("PartOpacity", id);
                }
            }
        }

        return map;
    }

    private static ParsedClip? ParseAnimationClipDump(string path)
    {
        var lines = File.ReadAllLines(path, Encoding.UTF8);
        if (lines.Length == 0 || !lines[0].TrimStart().StartsWith("AnimationClip", StringComparison.Ordinal))
            return null;

        var clip = new ParsedClip();
        string section = "root";
        bool inStreamedData = false;
        bool inDenseSamples = false;
        bool inConstantData = false;
        bool inGenericBindings = false;
        int sectionIndent = 0;

        foreach (var rawLine in lines)
        {
            if (string.IsNullOrWhiteSpace(rawLine))
                continue;

            int indent = 0;
            while (indent < rawLine.Length && rawLine[indent] == '\t')
                indent++;
            var line = rawLine.AsSpan(indent).Trim();

            if (indent <= sectionIndent)
            {
                if (inStreamedData) inStreamedData = false;
                if (inDenseSamples) inDenseSamples = false;
                if (inConstantData) inConstantData = false;
                if (inGenericBindings && indent <= 1) inGenericBindings = false;
            }

            if (line.StartsWith("StreamedClip m_StreamedClip", StringComparison.Ordinal))
            {
                section = "streamed";
                sectionIndent = indent;
                continue;
            }
            if (line.StartsWith("DenseClip m_DenseClip", StringComparison.Ordinal))
            {
                section = "dense";
                sectionIndent = indent;
                continue;
            }
            if (line.StartsWith("ConstantClip m_ConstantClip", StringComparison.Ordinal))
            {
                section = "constant";
                sectionIndent = indent;
                continue;
            }
            if (line.StartsWith("vector genericBindings", StringComparison.Ordinal))
            {
                section = "bindings";
                inGenericBindings = true;
                sectionIndent = indent;
                continue;
            }
            if (indent == 2 && TryParseFloat(line, "float m_StartTime = ", out var clipStart))
            {
                clip.StartTime = clipStart;
                continue;
            }
            if (indent == 2 && TryParseFloat(line, "float m_StopTime = ", out var clipStop))
            {
                clip.StopTime = clipStop;
                continue;
            }
            if (line.StartsWith("PPtrCurve", StringComparison.Ordinal) || line.StartsWith("vector pptrCurveMapping", StringComparison.Ordinal))
            {
                inGenericBindings = false;
                section = "other";
                continue;
            }

            if (section == "root")
            {
                if (TryParseString(line, "string m_Name = ", out var name))
                    clip.Name = name;
                else if (TryParseFloat(line, "float m_SampleRate = ", out var sr) && indent == 1)
                    clip.SampleRate = sr;
                else if (TryParseFloat(line, "float m_StartTime = ", out var st))
                    clip.StartTime = st;
                else if (TryParseFloat(line, "float m_StopTime = ", out var et))
                    clip.StopTime = et;
            }
            else if (section == "streamed")
            {
                if (line.StartsWith("vector data", StringComparison.Ordinal))
                {
                    inStreamedData = true;
                    continue;
                }
                if (TryParseInt(line, "UInt16 curveCount = ", out var cc))
                {
                    clip.StreamedCurveCount = cc;
                    inStreamedData = false;
                }
                else if (inStreamedData && TryParseUInt(line, "unsigned int data = ", out var uval))
                {
                    clip.StreamedData.Add(uval);
                }
            }
            else if (section == "dense")
            {
                if (TryParseInt(line, "int m_FrameCount = ", out var fc))
                    clip.DenseFrameCount = fc;
                else if (TryParseInt(line, "unsigned int m_CurveCount = ", out var dcc))
                    clip.DenseCurveCount = dcc;
                else if (TryParseFloat(line, "float m_SampleRate = ", out var dsr))
                    clip.DenseSampleRate = dsr;
                else if (TryParseFloat(line, "float m_BeginTime = ", out var dbt))
                    clip.DenseBeginTime = dbt;
                else if (line.StartsWith("vector m_SampleArray", StringComparison.Ordinal))
                    inDenseSamples = true;
                else if (inDenseSamples && TryParseFloat(line, "float data = ", out var sv))
                    clip.DenseSamples.Add(sv);
            }
            else if (section == "constant")
            {
                if (line.StartsWith("vector data", StringComparison.Ordinal))
                    inConstantData = true;
                else if (inConstantData && TryParseFloat(line, "float data = ", out var cv))
                    clip.ConstantData.Add(cv);
            }
            else if (section == "bindings" && inGenericBindings)
            {
                if (TryParseUInt(line, "unsigned int path = ", out var bp))
                    clip.BindingPaths.Add(bp);
            }
            else
            {
                if (TryParseFloat(line, "float m_StartTime = ", out var st))
                    clip.StartTime = st;
                else if (TryParseFloat(line, "float m_StopTime = ", out var et))
                    clip.StopTime = et;
            }
        }

        return clip;
    }

    private static Motion3File? BuildMotion3(ParsedClip clip, Dictionary<uint, TargetInfo> hashMap)
    {
        float duration = MathF.Max(0f, clip.StopTime - clip.StartTime);
        int totalCurves = clip.StreamedCurveCount + clip.DenseCurveCount + clip.ConstantData.Count;
        var curveKeyframes = new List<Keyframe>[totalCurves];
        for (int i = 0; i < totalCurves; i++)
            curveKeyframes[i] = [];

        // 1. Decode StreamedClip (Unity packed frames: [float time, uint keyCount, keyCount * (uint index, float c0, float c1, float c2, float c3)])
        // Wait: AssetStudioModCLI dumps StreamedClip curve coefficients in order (inSlope, outSlope, value) or cubic polynomial:
        // Unity StreamedClipCurveKey: index(uint), coeff[0](t^3), coeff[1](t^2), coeff[2](t^1), coeff[3](value)
        int pos = 0;
        var data = clip.StreamedData;
        while (pos + 1 < data.Count)
        {
            float frameTime = BitConverter.UInt32BitsToSingle(data[pos++]);
            int keyCount = (int)data[pos++];
            if (keyCount < 0 || pos + keyCount * 5 > data.Count)
                break;

            for (int k = 0; k < keyCount; k++)
            {
                int curveIdx = (int)data[pos++];
                float c0 = BitConverter.UInt32BitsToSingle(data[pos++]); // a (t^3)
                float c1 = BitConverter.UInt32BitsToSingle(data[pos++]); // b (t^2)
                float c2 = BitConverter.UInt32BitsToSingle(data[pos++]); // c (t^1 = outSlope)
                float c3 = BitConverter.UInt32BitsToSingle(data[pos++]); // d (value)

                if (frameTime < -1e20f || curveIdx < 0 || curveIdx >= clip.StreamedCurveCount)
                    continue;

                float clampedTime = frameTime;
                if (clampedTime > duration && duration > 0f)
                    clampedTime = duration;
                if (clampedTime < 0f)
                    clampedTime = 0f;

                var list = curveKeyframes[curveIdx];
                bool hasCubic = float.IsFinite(c0) && float.IsFinite(c1) && float.IsFinite(c2) && float.IsFinite(c3);
                list.Add(new Keyframe(clampedTime, float.IsFinite(c3) ? c3 : 0f, c0, c1, c2, hasCubic));
            }
        }

        // 2. Decode DenseClip
        int denseBase = clip.StreamedCurveCount;
        if (clip.DenseCurveCount > 0 && clip.DenseFrameCount > 0 && clip.DenseSampleRate > 0f)
        {
            for (int f = 0; f < clip.DenseFrameCount; f++)
            {
                float t = clip.DenseBeginTime + f / clip.DenseSampleRate;
                int rowOffset = f * clip.DenseCurveCount;
                for (int c = 0; c < clip.DenseCurveCount; c++)
                {
                    int sampleIdx = rowOffset + c;
                    if (sampleIdx >= clip.DenseSamples.Count)
                        break;
                    float v = clip.DenseSamples[sampleIdx];
                    curveKeyframes[denseBase + c].Add(new Keyframe(t, v, 0f, 0f, 0f, false));
                }
            }
        }

        // 3. Decode ConstantClip
        int constBase = clip.StreamedCurveCount + clip.DenseCurveCount;
        for (int c = 0; c < clip.ConstantData.Count; c++)
        {
            float v = clip.ConstantData[c];
            curveKeyframes[constBase + c].Add(new Keyframe(0f, v, 0f, 0f, 0f, false));
            if (duration > 0f)
                curveKeyframes[constBase + c].Add(new Keyframe(duration, v, 0f, 0f, 0f, false));
        }

        // 4. Build Motion3 Curves using genericBindings CRC32 hashes
        var curves = new List<Motion3Curve>();
        int totalSegments = 0;
        int totalPoints = 0;

        int bindLimit = Math.Min(totalCurves, clip.BindingPaths.Count);
        for (int i = 0; i < bindLimit; i++)
        {
            uint pathHash = clip.BindingPaths[i];
            if (!hashMap.TryGetValue(pathHash, out var targetInfo))
                continue;

            var keys = curveKeyframes[i];
            if (keys.Count == 0)
                continue;

            // Deduplicate identical timestamps (keep last)
            var cleaned = new List<Keyframe>(keys.Count);
            foreach (var k in keys)
            {
                if (cleaned.Count > 0 && MathF.Abs(cleaned[^1].Time - k.Time) < 1e-5f)
                    cleaned[^1] = k;
                else
                    cleaned.Add(k);
            }

            // Ensure curve starts at t=0
            var segments = new List<float>(cleaned.Count * 3);
            segments.Add(Round3(cleaned[0].Time));
            segments.Add(Round3(cleaned[0].Value));
            totalPoints++;

            for (int k = 1; k < cleaned.Count; k++)
            {
                var prev = cleaned[k - 1];
                var curr = cleaned[k];
                float dt = curr.Time - prev.Time;
                if (dt <= 1e-5f)
                    continue;

                bool emitBezier = false;
                if (prev.HasCubic)
                {
                    // Evaluate Unity StreamedClip cubic polynomial p(tau) = c0*tau^3 + c1*tau^2 + c2*tau + c3
                    // p'(0) = c2, p'(dt) = 3*c0*dt^2 + 2*c1*dt + c2
                    float outSlope = prev.C2;
                    float inSlope = 3f * prev.C0 * dt * dt + 2f * prev.C1 * dt + prev.C2;
                    float third = dt / 3f;
                    float p1y = prev.Value + outSlope * third;
                    float p2y = curr.Value - inSlope * third;

                    // Check if actually non-linear and numerically safe (no Infinity/overshoot spikes)
                    float lin1 = prev.Value + (curr.Value - prev.Value) / 3f;
                    float lin2 = prev.Value + (curr.Value - prev.Value) * (2f / 3f);
                    float maxSpan = MathF.Max(MathF.Abs(curr.Value - prev.Value), 1f) * 4f;
                    bool isCurved = MathF.Abs(p1y - lin1) > 1e-3f || MathF.Abs(p2y - lin2) > 1e-3f;
                    bool isFiniteAndSafe =
                        float.IsFinite(p1y) && float.IsFinite(p2y) &&
                        MathF.Abs(p1y - prev.Value) <= maxSpan &&
                        MathF.Abs(p2y - curr.Value) <= maxSpan;

                    if (isCurved && isFiniteAndSafe)
                    {
                        segments.Add(1f); // Bezier segment
                        segments.Add(Round3(prev.Time + third));
                        segments.Add(Round3(p1y));
                        segments.Add(Round3(curr.Time - third));
                        segments.Add(Round3(p2y));
                        segments.Add(Round3(curr.Time));
                        segments.Add(Round3(curr.Value));
                        totalSegments++;
                        totalPoints += 3;
                        emitBezier = true;
                    }
                }

                if (!emitBezier)
                {
                    segments.Add(0f); // Linear segment
                    segments.Add(Round3(curr.Time));
                    segments.Add(Round3(curr.Value));
                    totalSegments++;
                    totalPoints++;
                }
            }

            // Ensure curve spans full clip duration
            if (duration > 0f && cleaned[^1].Time < duration - 1e-4f)
            {
                segments.Add(0f);
                segments.Add(Round3(duration));
                segments.Add(Round3(cleaned[^1].Value));
                totalSegments++;
                totalPoints++;
            }

            curves.Add(new Motion3Curve
            {
                Target = targetInfo.Target,
                Id = targetInfo.Id,
                Segments = segments,
            });
        }

        return new Motion3File
        {
            Version = 3,
            Meta = new Motion3Meta
            {
                Duration = Round3(duration),
                Fps = clip.SampleRate,
                Loop = true,
                AreBeziersRestricted = true,
                CurveCount = curves.Count,
                TotalSegmentCount = totalSegments,
                TotalPointCount = totalPoints,
                UserDataCount = 0,
                TotalUserDataSize = 0,
            },
            Curves = curves,
        };
    }

    private static void PatchModel3Json(string model3Path, SortedDictionary<string, List<Dictionary<string, string>>> motionEntries)
    {
        var node = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(model3Path, Encoding.UTF8));
        if (node is not System.Text.Json.Nodes.JsonObject root)
            return;

        if (root["FileReferences"] is not System.Text.Json.Nodes.JsonObject refs)
        {
            refs = new System.Text.Json.Nodes.JsonObject();
            root["FileReferences"] = refs;
        }

        var motionsObj = new System.Text.Json.Nodes.JsonObject();
        foreach (var (key, list) in motionEntries)
        {
            var arr = new System.Text.Json.Nodes.JsonArray();
            foreach (var item in list)
            {
                var obj = new System.Text.Json.Nodes.JsonObject();
                foreach (var (k, v) in item)
                    obj[k] = v;
                arr.Add(obj);
            }
            motionsObj[key] = arr;
        }
        refs["Motions"] = motionsObj;

        File.WriteAllText(model3Path, root.ToJsonString(new JsonSerializerOptions { WriteIndented = true }), Utf8NoBom);
    }

    private static float Round3(float v) => float.IsFinite(v) ? MathF.Round(v, 3) : 0f;

    private static bool TryParseString(ReadOnlySpan<char> line, string prefix, out string value)
    {
        if (line.StartsWith(prefix, StringComparison.Ordinal))
        {
            value = line[prefix.Length..].Trim().Trim('"').ToString();
            return true;
        }
        value = string.Empty;
        return false;
    }

    private static bool TryParseFloat(ReadOnlySpan<char> line, string prefix, out float value)
    {
        if (line.StartsWith(prefix, StringComparison.Ordinal))
            return float.TryParse(line[prefix.Length..].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out value);
        value = 0f;
        return false;
    }

    private static bool TryParseInt(ReadOnlySpan<char> line, string prefix, out int value)
    {
        if (line.StartsWith(prefix, StringComparison.Ordinal))
            return int.TryParse(line[prefix.Length..].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out value);
        value = 0;
        return false;
    }

    private static bool TryParseUInt(ReadOnlySpan<char> line, string prefix, out uint value)
    {
        if (line.StartsWith(prefix, StringComparison.Ordinal))
            return uint.TryParse(line[prefix.Length..].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out value);
        value = 0;
        return false;
    }
}
