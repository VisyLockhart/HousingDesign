using CUE4Parse.Compression;
using CUE4Parse.FileProvider;
using CUE4Parse.MappingsProvider.Usmap;
using CUE4Parse.UE4.Assets.Exports.StaticMesh;
using CUE4Parse.UE4.Versions;
using CUE4Parse_Conversion;
using CUE4Parse_Conversion.Options;
using Newtonsoft.Json;

// Re:MakePlace 資源檔讀取器。由 tools/build-models.mjs 在 Docker 的 .NET SDK 容器裡執行(見 tools/models/docker.mjs)。
// 這裡只負責讀檔與轉檔;對照表等邏輯在 tools/models/*.mjs。
//
//   list                    所有資源路徑 → /work/raw/files.json
//   json  <清單檔> <輸出檔>  清單裡的資源完整內容 → { 路徑: [exports] }
//   types <清單檔> <輸出檔>  清單裡每個資源的 export 種類與模型的材質槽 → { 路徑: { types, materials } }
//   gltf  <清單檔>          清單裡的模型、貼圖轉成 GLB / PNG → /work/gltf/
//
// 掛載:/remake = Re:MakePlace 資料夾(唯讀)、/work = tools/.cache/models、/usmap = 欄位對照檔
if (args.Length == 0) { Console.Error.WriteLine("usage: list | json <list> <out> | gltf <list>"); return 2; }

var oodlePath = Path.Combine("/work/oodle", OodleHelper.OODLE_NAME_LINUX);
if (!File.Exists(oodlePath)) {
  Directory.CreateDirectory("/work/oodle");
  using var http = new HttpClient();
  if (!await OodleHelper.DownloadOodleDllFromOodleUEAsync(http, oodlePath, default)) {
    Console.Error.WriteLine("無法下載 Oodle 解壓函式庫"); return 1;
  }
}
OodleHelper.Initialize(oodlePath);

var usmap = Directory.GetFiles("/usmap", "*.usmap").SingleOrDefault();
if (usmap is null) { Console.Error.WriteLine("找不到 .usmap 欄位對照檔"); return 1; }

var provider = new DefaultFileProvider("/remake/MakePlace/Content/Paks", SearchOption.TopDirectoryOnly, new VersionContainer(EGame.GAME_UE5_3));
provider.MappingsContainer = new FileUsmapTypeMappingsProvider(usmap, StringComparer.OrdinalIgnoreCase);
provider.Initialize();
provider.Mount();
Console.WriteLine($"files: {provider.Files.Count}");

List<string> ReadList(string path) => File.ReadAllLines(path).Where(l => l.Trim().Length > 0).ToList();
var failed = 0;

switch (args[0]) {
  case "list": {
    Directory.CreateDirectory("/work/raw");
    var paths = provider.Files.Values.Select(f => f.Path)
      .Where(p => p.EndsWith(".uasset", StringComparison.OrdinalIgnoreCase) || p.EndsWith(".umap", StringComparison.OrdinalIgnoreCase))
      .OrderBy(p => p, StringComparer.Ordinal).ToList();
    File.WriteAllText("/work/raw/files.json", JsonConvert.SerializeObject(paths));
    Console.WriteLine($"OK list: {paths.Count}");
    break;
  }
  case "json": {
    var result = new Dictionary<string, object>();
    foreach (var p in ReadList(args[1])) {
      try { result[p] = provider.LoadPackage(p).GetExports().ToList(); }
      catch (Exception e) { failed++; Console.WriteLine($"FAIL {p}: {e.GetType().Name}: {e.Message}"); }
    }
    File.WriteAllText(args[2], JsonConvert.SerializeObject(result));
    Console.WriteLine($"OK json: {result.Count}, failed {failed}");
    break;
  }
  case "types": {
    // 只要知道每個資源是模型、材質還是貼圖,不輸出內容(模型的 JSON 很大)
    // 模型另外列出材質槽(依序),轉檔時用來對到材質實例
    var result = new Dictionary<string, object>();
    foreach (var p in ReadList(args[1])) {
      try {
        var exports = provider.LoadPackage(p).GetExports().ToList();
        var mesh = exports.OfType<UStaticMesh>().FirstOrDefault();
        result[p] = new {
          types = exports.Select(o => o.ExportType).ToArray(),
          materials = mesh?.StaticMaterials?.Select(m => m.MaterialInterface?.ResolvedObject?.GetPathName() ?? "").ToArray(),
        };
      }
      catch (Exception e) { failed++; Console.WriteLine($"FAIL {p}: {e.GetType().Name}: {e.Message}"); }
    }
    File.WriteAllText(args[2], JsonConvert.SerializeObject(result));
    Console.WriteLine($"OK types: {result.Count}, failed {failed}");
    break;
  }
  case "gltf": {
    var outDir = "/work/gltf"; Directory.CreateDirectory(outDir);
    var options = new ExportOptions(meshFormat: EMeshFormat.Gltf2, textureFormat: ETextureFormat.Png, exportMaterials: true);
    var session = new ExportSession(null!);
    foreach (var p in ReadList(args[1])) {
      try {
        foreach (var o in provider.LoadPackage(p).GetExports().Where(o => o.ExportType is "StaticMesh" or "Texture2D")) session.Add(o);
      } catch (Exception e) { failed++; Console.WriteLine($"FAIL load {p}: {e.GetType().Name}: {e.Message}"); }
    }
    var results = await session.RunAsync(outDir, options, null, default);
    foreach (var r in results.Where(r => !r.Success)) { failed++; Console.WriteLine($"FAIL {r.ObjectPath}: {r.Error?.Message}"); }
    Console.WriteLine($"OK gltf: {results.Count(r => r.Success)}, failed {failed}");
    break;
  }
  default:
    Console.Error.WriteLine($"unknown command {args[0]}"); return 2;
}
return 0;
