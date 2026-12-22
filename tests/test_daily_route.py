from pathlib import Path

import yaml


def test_owner_route():
    jobs = yaml.safe_load(Path('.github/workflows/daily_radar.yml').read_text())['jobs']
    old = jobs['telegram']['steps'][-1]
    assert 'HAJIMI_OWNER' in old['env']
    assert '"$TELEGRAM_CHAT_ID" = "$HAJIMI_OWNER"' in old['run']
    assert 'ai-radar brief' in old['run']
    new = jobs['hajimi']['steps'][-1]
    assert 'HAJIMI_DAILY_KEY' in new['env']
    assert 'TELEGRAM_BOT_TOKEN' not in new['env']
    assert 'inputs.send_telegram' in new['env']['DELIVER']
    assert 'github.event_name' in new['env']['DELIVER']
    assert 'User-Agent' in new['run'] and 'AI-Radar/' in new['run']
