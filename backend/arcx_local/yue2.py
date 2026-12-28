"""ARCX-Baustein "yue2-music": Musik mit YuE2 in einem lokalen ComfyUI (ab Version 0.36)."""
from __future__ import annotations

from typing import Any, Dict, Mapping

from backend.arcx_local import guarded
from backend.arcx_local.comfyui import Graph, render, seed


def _graph(style: str, lyrics: str, seconds: float, checkpoint: str) -> Graph:
    """Der offizielle Ablauf „YuE2: Text to Music“ mit Melodieplanung."""
    words, start = {"clip": ["1", 1], "style": style, "lyrics": lyrics, "mode": "full"}, seed()
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": checkpoint}},
        "2": {"class_type": "YuE2GenerateABC", "inputs": {
            **words, "seed": start, "max_abc_tokens": 8192, "temperature": 0.7, "top_p": 0.9, "top_k": 30,
            "repetition_penalty": 1.005, "penalty_window": 100}},
        "3": {"class_type": "YuE2GenerateMusic", "inputs": {
            **words, "abc": ["2", 0], "seed": start, "max_duration": seconds, "temperature": 1.0, "top_p": 0.95,
            "top_k": 100, "repetition_penalty": 1.2}},
        "4": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["3", 0]}},
        "5": {"class_type": "EmptyYuE2LatentAudio", "inputs": {"seconds": ["3", 1], "batch_size": 1}},
        "6": {"class_type": "KSampler", "inputs": {
            "model": ["1", 0], "positive": ["3", 0], "negative": ["4", 0], "latent_image": ["5", 0], "seed": start,
            "steps": 32, "cfg": 1.0, "sampler_name": "dpm_2", "scheduler": "sgm_uniform", "denoise": 1.0}},
        "7": {"class_type": "VAEDecodeAudio", "inputs": {"samples": ["6", 0], "vae": ["1", 2]}},
        "8": {"class_type": "SaveAudio", "inputs": {"audio": ["7", 0], "filename_prefix": "archon_yue2"}},
    }


async def _music(inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any]) -> Dict[str, Any]:
    seconds = max(5.0, min(float(settings.get("max_duration_sec") or 120), 360.0))
    graph = _graph(str(inputs.get("style_prompt") or "").strip(), str(inputs.get("lyrics") or "").strip(), seconds, str(settings.get("checkpoint") or ""))
    paths = await render(graph, settings, folder, node)
    return {"audio_path": paths[0], "content": f"Musik erzeugt: {paths[0]}"}


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    return await guarded(_music(inputs, settings, artifact_dir, node))
