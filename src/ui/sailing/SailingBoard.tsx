import { useState } from 'react';
import { useApp } from '../../state/store';
import { NOTICE_KINDS, type NoticeKind } from '../../engine/committee';
import { addNotice, hourOf, noticeNo, opsOf } from '../../engine/regatta-ops';
import { nowIso, uid } from '../../engine/types';
import { fmtDateFull } from '../../engine/output';
import { Empty, Field, Page, Panel } from '../kit';
import { useT } from '../../i18n';

/** The notice board of the event page. Notices written in the panel arrive here too. */
export default function SailingBoard() {
  const { domain, update } = useApp();
  const t = useT();
  const { notices } = opsOf(domain);
  const [draft, setDraft] = useState({ kind: 'notice' as NoticeKind, title: '', text: '' });
  return (
    <Page title={t('board.title')} sub={t('board.sub')}>
      <Panel title={t('board.new')}>
        <form className="stack" onSubmit={e => {
          e.preventDefault();
          if (!draft.title.trim()) return;
          update(d => addNotice(d, { id: uid('note'), at: nowIso(), kind: draft.kind, title: draft.title.trim(), text: draft.text.trim() }), 'notice.edit');
          setDraft({ ...draft, title: '', text: '' });
        }}>
          <div className="grid2">
            <Field label={t('board.kind')}><select value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value as NoticeKind })}>{NOTICE_KINDS.map(k => <option key={k} value={k}>{t(`board.kind.${k}`)}</option>)}</select></Field>
            <Field label={t('board.heading')}><input value={draft.title} maxLength={120} onChange={e => setDraft({ ...draft, title: e.target.value })} /></Field>
          </div>
          <Field label={t('board.text')}><textarea rows={4} value={draft.text} maxLength={2000} onChange={e => setDraft({ ...draft, text: e.target.value })} /></Field>
          <div><button className="btn primary" type="submit" disabled={!draft.title.trim()}>{t('board.add')}</button></div>
        </form>
      </Panel>
      <Panel title={t('board.list', { n: notices.length })}>
        {notices.length === 0 ? <Empty title={t('board.none')} hint={t('board.noneHint')} /> : notices.map((n, i, all) => (
          <div key={n.id} className="race"><div className="race-head">
            <b>{t('board.no', { n: noticeNo(all, i) })} {n.title}</b><span className="muted race-info">{t(`board.kind.${n.kind ?? 'notice'}`)}, {fmtDateFull(n.at)}, {hourOf(n.at)}</span>
            <button className="btn sm quiet" onClick={() => update(d => ({ ...d, regatta: { ...opsOf(d), notices: opsOf(d).notices.filter(x => x.id !== n.id) } }), 'notice.edit')}>{t('common.remove')}</button>
          </div>{n.text && <p className="notes-text">{n.text}</p>}</div>
        ))}
      </Panel>
    </Page>
  );
}
