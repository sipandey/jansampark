# MODNet portrait matting (D-030)

- File: `model.onnx` (fp32, 25,888,640 bytes)
- sha256: `07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9`
- Source: https://huggingface.co/Xenova/modnet (ONNX export of https://github.com/ZHKKKe/MODNet)
- Licence: Apache-2.0 (`LICENSE` in this folder, from the upstream repository)
- Downloaded 2026-12-07 with the owner's approval.

Used only to separate the person from the photo's background (`src/core/photos/cutout/matting.ts`), run
locally with onnxruntime-web (WASM). It does not generate or alter faces.
