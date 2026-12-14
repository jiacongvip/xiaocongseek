"""xcy_qc_plugin.py —— 成片自动质检插件（Post-Render QC Plugin）

职责：
  - 将 xcy_qc.py 包装为所有剪辑模板共用的尾部质检插件；
  - 自动检查黑帧、长时间静音、响度（LUFS）、时长偏差、分辨率与编码健康度；
  - 永不阻塞出片，异常时返回 warn 摘要供前端展示。
"""

from __future__ import annotations

from typing import Any


def run_post_render_qc(
    out_path: str,
    expected_duration: float | None = None,
    expected_size: tuple[int, int] | None = None,
) -> dict[str, Any]:
    try:
        import xcy_qc
        res = xcy_qc.qc(
            out_path,
            expected_duration=expected_duration,
            expected_size=expected_size,
        )
        checks = res.get('checks') or []
        issues = [
            f"{c.get('name')}：{c.get('detail')}"
            for c in checks
            if c.get('status') in ('warn', 'fail')
        ]
        res['summary'] = '质检通过' if not issues else '；'.join(issues[:3])
        return res
    except Exception as exc:  # noqa: BLE001
        return {
            'ok': True,
            'status': 'warn',
            'summary': f'质检跳过：{exc}',
            'error': str(exc),
            'checks': [],
        }
