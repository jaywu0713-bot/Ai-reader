"""Load and validate YAML Source Registry files."""

from pathlib import Path

import yaml

from ai_radar.models import SourceCategory, SourceDefinition, SourceFile

DEFAULT_SOURCES_DIR = Path("config/sources")


def load_source_file(path: Path) -> list[SourceDefinition]:
    """Load and validate a single YAML source file."""
    raw_text = path.read_text(encoding="utf-8")
    data = yaml.safe_load(raw_text)
    if data is None:
        return []
    parsed = SourceFile.model_validate(data)
    return parsed.sources


def load_registry(
    sources_dir: Path = DEFAULT_SOURCES_DIR,
    category: SourceCategory | None = None,
) -> list[SourceDefinition]:
    """Load all YAML files in sources_dir and enforce globally unique source IDs."""
    if not sources_dir.exists():
        raise FileNotFoundError(f"Sources directory not found: {sources_dir}")

    yaml_files = sorted(
        p for p in sources_dir.iterdir() if p.is_file() and p.suffix in {".yaml", ".yml"}
    )
    if not yaml_files:
        raise FileNotFoundError(f"No YAML files found in: {sources_dir}")

    seen_ids: dict[str, Path] = {}
    all_sources: list[SourceDefinition] = []

    for file_path in yaml_files:
        file_sources = load_source_file(file_path)
        for src in file_sources:
            if src.id in seen_ids:
                raise ValueError(
                    f"Duplicate source id '{src.id}' in {file_path} "
                    f"(already defined in {seen_ids[src.id]})"
                )
            seen_ids[src.id] = file_path
            if category is None or src.category == category:
                all_sources.append(src)

    return all_sources
