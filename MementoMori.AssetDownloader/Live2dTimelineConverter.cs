using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ConsoleApp1;

/// <summary>
/// Pure C# (zero external dependency) converter from AssetStudioModCLI MonoBehaviour text/JSON dumps
/// to per-character Live2D voice timeline.json files (Characters/CHR_XXXXXX/timeline.json).
/// </summary>
public static partial class Live2dTimelineConverter
{
    private static readonly UTF8Encoding Utf8NoBom = new(false);

    private static readonly Dictionary<string, string> TrackNormalize = new(StringComparer.Ordinal)
    {
        ["Animation"] = "Animation",
        ["Animation (1)"] = "Animation",
        ["Animation Track"] = "Animation",
        ["Character Animation Track"] = "Animation",
        ["Emotion"] = "Emotion",
        ["Emotion (1)"] = "Emotion",
        ["Character Emotion Track"] = "Emotion",
        ["EyeEmotion"] = "EyeEmotion",
        ["Character Eye Emotion Track"] = "EyeEmotion",
        ["Character Eye Emotion Track (1)"] = "EyeEmotion",
        ["FaceEmotion"] = "FaceEmotion",
        ["LookEmotion"] = "LookEmotion",
        ["Character Look Emotion Track"] = "LookEmotion",
        ["Character Look Emotion Track (1)"] = "LookEmotion",
        ["Blink"] = "Blink",
        ["Blink (1)"] = "Blink",
        ["Character Blink Track"] = "Blink",
        ["Character Blink Track (1)"] = "Blink",
        ["Voice"] = "Voice",
        ["Character Voice Track"] = "Voice",
        ["MouthWeight"] = "MouthWeight",
        ["MouthWeight (1)"] = "MouthWeight",
        ["Character Mouth Weight Track"] = "MouthWeight",
        ["SubBlink"] = "SubBlink",
        ["SubEyeEmotion"] = "SubEyeEmotion",
        ["SubFaceEmotion"] = "SubFaceEmotion",
        ["SubLookEmotion"] = "SubLookEmotion",
        ["MouseOpenTarget"] = "MouthOpenTarget",
        ["Character Mouth Open Target Track"] = "MouthOpenTarget",
        ["MouseOpening"] = "MouthOpening",
        ["Character Mouth Opening Track"] = "MouthOpening",
        ["Character Mouth Opening Track (1)"] = "MouthOpening",
    };

    private static readonly HashSet<string> FullEmotionTracks = new(StringComparer.Ordinal)
    {
        "Emotion", "FaceEmotion", "SubFaceEmotion"
    };

    private static readonly HashSet<string> EyeEmotionTracks = new(StringComparer.Ordinal)
    {
        "EyeEmotion", "SubEyeEmotion"
    };

    private static readonly HashSet<string> LookEmotionTracks = new(StringComparer.Ordinal)
    {
        "LookEmotion", "SubLookEmotion"
    };

    private static readonly HashSet<string> BlinkTracks = new(StringComparer.Ordinal)
    {
        "Blink", "SubBlink"
    };

    [GeneratedRegex(@"^CT_JP_(\d{6})_(Mypage_\d+|Monologue_\d+)$")]
    private static partial Regex TimelineNameRegex();

    [GeneratedRegex(@"CHR_\d{6}")]
    private static partial Regex ChrIdRegex();

    [GeneratedRegex(@"#(-?\d+)")]
    private static partial Regex PathIdInFileNameRegex();

    [GeneratedRegex(@"^\s*(?:(?<tab>\d+)\s+)?(?<type>\S+)\s+(?<name>[^\s=]+)(?:\s*=\s*(?<val>.*))?$")]
    private static partial Regex DumpLineRegex();

    private sealed class DumpObject
    {
        public string Name { get; set; } = string.Empty;
        public string? ChrId { get; set; }
        public long? PathId { get; set; }
        public Dictionary<string, string> Scalars { get; } = new(StringComparer.Ordinal);
        public List<long> TrackPathIds { get; } = [];
        public List<DumpClip> Clips { get; } = [];
    }

    private sealed class DumpClip
    {
        public double Start { get; set; }
        public double Duration { get; set; }
        public long AssetPathId { get; set; }
    }

    /// <summary>
    /// Converts all dumped Timeline MonoBehaviour files under <paramref name="dumpRoot"/>
    /// into per-character timeline.json files under <paramref name="charactersOutputRoot"/> (e.g. exportedAssetsPath/Characters).
    /// </summary>
    public static int ConvertAllInDirectory(string dumpRoot, string charactersOutputRoot, Action<string>? log = null)
    {
        if (!Directory.Exists(dumpRoot))
            return 0;

        var dumpFiles = Directory.GetFiles(dumpRoot, "*.*", SearchOption.AllDirectories)
            .Where(f => f.EndsWith(".txt", StringComparison.OrdinalIgnoreCase) || f.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
            .ToArray();

        if (dumpFiles.Length == 0)
            return 0;

        var byPathId = new Dictionary<long, DumpObject>();
        var byChrAndPathId = new Dictionary<string, Dictionary<long, DumpObject>>(StringComparer.Ordinal);
        var timelines = new List<(string ChrId, string ShortName, DumpObject Obj)>();

        foreach (var file in dumpFiles)
        {
            DumpObject? obj;
            try
            {
                obj = file.EndsWith(".json", StringComparison.OrdinalIgnoreCase)
                    ? ParseJsonDump(file)
                    : ParseTextDump(file);
            }
            catch
            {
                continue;
            }

            if (obj == null)
                continue;

            var relMatch = ChrIdRegex().Match(file);
            if (relMatch.Success)
                obj.ChrId = relMatch.Value;

            if (obj.PathId == null)
            {
                var pm = PathIdInFileNameRegex().Match(Path.GetFileNameWithoutExtension(file));
                if (pm.Success && long.TryParse(pm.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var pid))
                    obj.PathId = pid;
            }

            if (obj.PathId is long p)
            {
                byPathId[p] = obj;
                if (obj.ChrId != null)
                {
                    if (!byChrAndPathId.TryGetValue(obj.ChrId, out var cmap))
                    {
                        cmap = new Dictionary<long, DumpObject>();
                        byChrAndPathId[obj.ChrId] = cmap;
                    }
                    cmap[p] = obj;
                }
            }

            var nm = TimelineNameRegex().Match(obj.Name);
            if (nm.Success)
            {
                var chrId = obj.ChrId ?? $"CHR_{nm.Groups[1].Value}";
                timelines.Add((chrId, nm.Groups[2].Value, obj));
            }
        }

        if (timelines.Count == 0)
            return 0;

        DumpObject? Resolve(string chrId, long pathId)
        {
            if (pathId == 0) return null;
            if (byChrAndPathId.TryGetValue(chrId, out var cmap) && cmap.TryGetValue(pathId, out var local))
                return local;
            return byPathId.GetValueOrDefault(pathId);
        }

        int exportedChars = 0;
        foreach (var grp in timelines.GroupBy(t => t.ChrId).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var chrId = grp.Key;
            var outMap = new SortedDictionary<string, Dictionary<string, List<Dictionary<string, object>>>>(StringComparer.Ordinal);

            foreach (var (_, shortName, tl) in grp.OrderBy(x => x.ShortName, StringComparer.Ordinal))
            {
                var entry = new Dictionary<string, List<Dictionary<string, object>>>(StringComparer.Ordinal);

                foreach (var trPid in tl.TrackPathIds)
                {
                    var tr = Resolve(chrId, trPid);
                    if (tr == null) continue;
                    if (!TrackNormalize.TryGetValue(tr.Name, out var trName))
                        continue;

                    var clips = new List<Dictionary<string, object>>();
                    foreach (var cl in tr.Clips)
                    {
                        var asset = Resolve(chrId, cl.AssetPathId);
                        double start = Round3(cl.Start);
                        double duration = Round3(cl.Duration);

                        if (trName == "Animation")
                        {
                            var item = new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["t"] = GetInt(asset, "AnimationType", 0),
                            };
                            var offset = Round3(GetDouble(asset, "AnimationOffsetSeconds", 0.0));
                            if (offset != 0.0) item["o"] = offset;
                            var evt = GetInt(asset, "AnimationEventType", 0);
                            if (evt != 0) item["e"] = evt;
                            clips.Add(item);
                        }
                        else if (FullEmotionTracks.Contains(trName))
                        {
                            var item = new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["f"] = GetLong(asset, "EmotionFlags", 0),
                                ["b"] = Round3(GetDouble(asset, "BlendTime", 0.3)),
                            };
                            var rb = Round3(GetDouble(asset, "ResetBlendTime", 0.3));
                            if (rb != 0.3) item["r"] = rb;
                            var lb = Round3(GetDouble(asset, "LookBlendTime", 0.15));
                            if (lb != 0.15) item["l"] = lb;
                            var rlb = Round3(GetDouble(asset, "ResetLookBlendTime", 0.15));
                            if (rlb != 0.15) item["rl"] = rlb;
                            var wf = GetLong(asset, "WeightEmotionFlags", 0);
                            if (wf != 0)
                            {
                                item["wf"] = wf;
                                item["w"] = Round3(GetDouble(asset, "Weight", 1.0));
                            }
                            var wf2 = GetLong(asset, "WeightEmotionFlags2", 0);
                            if (wf2 != 0)
                            {
                                item["wf2"] = wf2;
                                item["w2"] = Round3(GetDouble(asset, "Weight2", 1.0));
                            }
                            clips.Add(item);
                        }
                        else if (EyeEmotionTracks.Contains(trName))
                        {
                            var item = new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["b"] = Round3(GetDouble(asset, "BlendTime", 0.3)),
                            };
                            var rb = Round3(GetDouble(asset, "ResetBlendTime", 0.3));
                            if (rb != 0.3) item["r"] = rb;
                            var ec = Round3(GetDouble(asset, "EyeClose", 0.0));
                            if (ec != 0.0) item["ec"] = ec;
                            var eg = Round3(GetDouble(asset, "EyeGrin", 0.0));
                            if (eg != 0.0) item["eg"] = eg;
                            clips.Add(item);
                        }
                        else if (LookEmotionTracks.Contains(trName))
                        {
                            var item = new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["l"] = Round3(GetDouble(asset, "LookBlendTime", 0.15)),
                            };
                            var rlb = Round3(GetDouble(asset, "ResetLookBlendTime", 0.15));
                            if (rlb != 0.15) item["rl"] = rlb;
                            var ud = Round3(GetDouble(asset, "LookUpDown", 0.0));
                            if (ud != 0.0) item["ud"] = ud;
                            var lr = Round3(GetDouble(asset, "LookRightLeft", 0.0));
                            if (lr != 0.0) item["lr"] = lr;
                            clips.Add(item);
                        }
                        else if (trName == "Voice")
                        {
                            var item = new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["id"] = GetInt(asset, "VoiceId", 0),
                            };
                            if (GetInt(asset, "IsSyncVoiceTimelineTime", 0) != 0) item["sync"] = 1;
                            var lang = GetInt(asset, "LanguageType", 0);
                            if (lang != 0) item["lang"] = lang;
                            var tt = GetInt(asset, "TimelineType", 0);
                            if (tt != 0) item["tt"] = tt;
                            clips.Add(item);
                        }
                        else if (trName == "MouthWeight")
                        {
                            clips.Add(new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["g"] = Round2(GetDouble(asset, "Gain", 1.0)),
                                ["sm"] = Round2(GetDouble(asset, "Smooth", 1.0)),
                            });
                        }
                        else if (trName == "MouthOpening")
                        {
                            var item = new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["v"] = Round3(GetDouble(asset, "MouseOpening", 0.0)),
                            };
                            var ib = Round3(GetDouble(asset, "InBlendTime", 0.0));
                            if (ib != 0.0) item["ib"] = ib;
                            var ob = Round3(GetDouble(asset, "OutBlendTime", 0.0));
                            if (ob != 0.0) item["ob"] = ob;
                            if (GetInt(asset, "IsNotPlayOutBlend", 0) != 0) item["no"] = 1;
                            clips.Add(item);
                        }
                        else if (BlinkTracks.Contains(trName))
                        {
                            clips.Add(new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["t"] = GetInt(asset, "BlinkAssetType", 0),
                            });
                        }
                        else if (trName == "MouthOpenTarget")
                        {
                            clips.Add(new Dictionary<string, object>(StringComparer.Ordinal)
                            {
                                ["s"] = start,
                                ["d"] = duration,
                                ["t"] = GetInt(asset, "EmotionTargetType", 0),
                            });
                        }
                    }

                    if (clips.Count > 0)
                    {
                        if (!entry.TryGetValue(trName, out var list))
                        {
                            list = [];
                            entry[trName] = list;
                        }
                        list.AddRange(clips);
                        list.Sort((a, b) => Convert.ToDouble(a["s"], CultureInfo.InvariantCulture)
                            .CompareTo(Convert.ToDouble(b["s"], CultureInfo.InvariantCulture)));
                    }
                }

                if (entry.Count > 0)
                    outMap[shortName] = entry;
            }

            if (outMap.Count == 0)
                continue;

            var dst = Path.Combine(charactersOutputRoot, chrId, "timeline.json");
            Directory.CreateDirectory(Path.GetDirectoryName(dst)!);
            var json = JsonSerializer.Serialize(outMap);
            File.WriteAllText(dst, json, Utf8NoBom);
            exportedChars++;
        }

        log?.Invoke($"Live2D timeline conversion finished: {exportedChars} character(s) generated");
        return exportedChars;
    }

    private static DumpObject? ParseTextDump(string path)
    {
        var obj = new DumpObject();
        var lines = File.ReadAllLines(path);
        if (lines.Length == 0) return null;

        string section = string.Empty;
        int sectionIndent = -1;
        DumpClip? currentClip = null;
        int clipIndent = -1;
        bool inClipAsset = false;

        foreach (var raw in lines)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            int indent = 0;
            while (indent < raw.Length && (raw[indent] == ' ' || raw[indent] == '\t')) indent++;

            var m = DumpLineRegex().Match(raw);
            if (!m.Success) continue;

            var name = m.Groups["name"].Value;
            var val = m.Groups["val"].Success ? m.Groups["val"].Value.Trim().Trim('"') : null;

            if (sectionIndent >= 0 && indent <= sectionIndent)
            {
                section = string.Empty;
                sectionIndent = -1;
                currentClip = null;
                clipIndent = -1;
                inClipAsset = false;
            }

            if (section == "m_Tracks")
            {
                if (name == "m_PathID" && val != null && long.TryParse(val, NumberStyles.Integer, CultureInfo.InvariantCulture, out var tpid))
                    obj.TrackPathIds.Add(tpid);
                continue;
            }

            if (section == "m_Clips")
            {
                if (name == "data" && val == null)
                {
                    currentClip = new DumpClip();
                    obj.Clips.Add(currentClip);
                    clipIndent = indent;
                    inClipAsset = false;
                    continue;
                }
                if (currentClip != null)
                {
                    if (indent <= clipIndent)
                    {
                        inClipAsset = false;
                    }
                    if (name == "m_Asset")
                    {
                        inClipAsset = true;
                        continue;
                    }
                    if (inClipAsset && name == "m_PathID" && val != null && long.TryParse(val, NumberStyles.Integer, CultureInfo.InvariantCulture, out var apid))
                    {
                        currentClip.AssetPathId = apid;
                        inClipAsset = false;
                    }
                    else if (!inClipAsset && name == "m_Start" && val != null && double.TryParse(val, NumberStyles.Float, CultureInfo.InvariantCulture, out var st))
                    {
                        currentClip.Start = st;
                    }
                    else if (!inClipAsset && name == "m_Duration" && val != null && double.TryParse(val, NumberStyles.Float, CultureInfo.InvariantCulture, out var dur))
                    {
                        currentClip.Duration = dur;
                    }
                }
                continue;
            }

            if (name == "m_Tracks" && val == null)
            {
                section = "m_Tracks";
                sectionIndent = indent;
                continue;
            }

            if (name == "m_Clips" && val == null)
            {
                section = "m_Clips";
                sectionIndent = indent;
                continue;
            }

            if (val != null)
            {
                if (name == "m_Name" && string.IsNullOrEmpty(obj.Name))
                    obj.Name = val;
                else if (name == "m_PathID" && obj.PathId == null && indent <= 4 && long.TryParse(val, NumberStyles.Integer, CultureInfo.InvariantCulture, out var opid))
                    obj.PathId = opid;
                else if (!obj.Scalars.ContainsKey(name))
                    obj.Scalars[name] = val;
            }
        }

        return string.IsNullOrEmpty(obj.Name) && obj.Scalars.Count == 0 && obj.TrackPathIds.Count == 0 && obj.Clips.Count == 0
            ? null
            : obj;
    }

    private static DumpObject? ParseJsonDump(string path)
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(path));
        var root = doc.RootElement;
        if (root.ValueKind != JsonValueKind.Object) return null;

        var obj = new DumpObject();
        foreach (var prop in root.EnumerateObject())
        {
            if (prop.Name == "m_Name" && prop.Value.ValueKind == JsonValueKind.String)
                obj.Name = prop.Value.GetString() ?? string.Empty;
            else if (prop.Name == "m_PathID" && prop.Value.TryGetInt64(out var opid))
                obj.PathId = opid;
            else if (prop.Name == "m_Tracks" && prop.Value.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in prop.Value.EnumerateArray())
                {
                    if (item.TryGetProperty("m_PathID", out var tp) && tp.TryGetInt64(out var tpid))
                        obj.TrackPathIds.Add(tpid);
                }
            }
            else if (prop.Name == "m_Clips" && prop.Value.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in prop.Value.EnumerateArray())
                {
                    var clip = new DumpClip();
                    if (item.TryGetProperty("m_Start", out var st) && st.TryGetDouble(out var sv)) clip.Start = sv;
                    if (item.TryGetProperty("m_Duration", out var du) && du.TryGetDouble(out var dv)) clip.Duration = dv;
                    if (item.TryGetProperty("m_Asset", out var ast) && ast.ValueKind == JsonValueKind.Object
                        && ast.TryGetProperty("m_PathID", out var ap) && ap.TryGetInt64(out var apid))
                        clip.AssetPathId = apid;
                    obj.Clips.Add(clip);
                }
            }
            else if (prop.Value.ValueKind is JsonValueKind.Number or JsonValueKind.String or JsonValueKind.True or JsonValueKind.False)
            {
                obj.Scalars[prop.Name] = prop.Value.ValueKind == JsonValueKind.True ? "1"
                    : prop.Value.ValueKind == JsonValueKind.False ? "0"
                    : prop.Value.ToString();
            }
        }
        return obj;
    }

    private static double GetDouble(DumpObject? obj, string key, double fallback)
    {
        if (obj == null || !obj.Scalars.TryGetValue(key, out var raw)) return fallback;
        return double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : fallback;
    }

    private static int GetInt(DumpObject? obj, string key, int fallback)
    {
        if (obj == null || !obj.Scalars.TryGetValue(key, out var raw)) return fallback;
        if (int.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var v)) return v;
        if (double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var dv)) return (int)dv;
        return fallback;
    }

    private static long GetLong(DumpObject? obj, string key, long fallback)
    {
        if (obj == null || !obj.Scalars.TryGetValue(key, out var raw)) return fallback;
        if (long.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var v)) return v;
        if (double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var dv)) return (long)dv;
        return fallback;
    }

    private static double Round3(double v) => Math.Round(v, 3, MidpointRounding.AwayFromZero);
    private static double Round2(double v) => Math.Round(v, 2, MidpointRounding.AwayFromZero);
}
