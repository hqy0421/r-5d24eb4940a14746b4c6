// 校样引用的规范化与定位。行引用只依赖“牌号 + 印面 + 行 id”，不依赖行的
// 位置或印字；因此重排顺序、改写印字后仍能回到同一块牌的同一印面和实物行。
// 原行被删除后引用明确失效，绝不会顺延到补进同位置的新行。

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/i;
const REF = /^([a-z0-9][a-z0-9-]{0,39})\/([AB])#([a-z0-9][a-z0-9-]{0,39})$/i;

export function rowRef(signId, side, rowId) {
  return String(signId) + '/' + String(side).toUpperCase() + '#' + String(rowId);
}

function parsedObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const signId = value.signId ?? value.sign ?? value.plateId;
  const side = value.side ?? value.face;
  const rowId = value.rowId ?? value.row;
  if (typeof signId !== 'string' || typeof side !== 'string' || typeof rowId !== 'string') return null;
  return normalize(signId, side, rowId);
}

function normalize(signId, side, rowId) {
  const face = side.toUpperCase();
  if (!ID.test(signId) || !['A', 'B'].includes(face) || !ID.test(rowId)) return null;
  return { signId, side: face, rowId };
}

export function parseRowRef(value) {
  if (typeof value === 'string') {
    const match = REF.exec(value.trim());
    return match ? { signId: match[1], side: match[2].toUpperCase(), rowId: match[3] } : null;
  }
  return parsedObject(value);
}

/**
 * Locate the exact physical row named by a proof reference.
 *
 * Returns `status: 'found'` with `location` (plate, face, row id, current position
 * and current copy) when the row still exists. Any missing row returns
 * `status: 'deleted'` (or `unknown-plate` / `unknown-face`) and a null `location`;
 * it never falls back to another row at the same position.
 */
export function resolveRowRef(project, value) {
  const parsed = parseRowRef(value);
  if (!parsed) {
    return {
      status: 'malformed', valid: false, ref: null, index: null, location: null,
      message: '引用格式无法识别，请使用“牌号/印面#行号”，例如 A-03/A#a-studio。',
    };
  }
  const ref = rowRef(parsed.signId, parsed.side, parsed.rowId);
  const sign = Array.isArray(project?.signs) ? project.signs.find(item => item.id === parsed.signId) : undefined;
  if (!sign) {
    return {
      status: 'unknown-plate', valid: false, ref, index: null, location: null,
      message: '引用已失效：牌 ' + parsed.signId + ' 已不在当前工作稿中。',
    };
  }
  const face = sign.faces?.[parsed.side];
  if (!face || !Array.isArray(face.rows)) {
    return {
      status: 'unknown-face', valid: false, ref, index: null, location: null,
      message: '引用已失效：' + parsed.signId + ' / ' + parsed.side + ' 面已不存在。',
    };
  }
  const index = face.rows.findIndex(item => item?.id === parsed.rowId);
  if (index < 0) {
    return {
      status: 'deleted', valid: false, ref, index: null, location: null,
      message: '引用已失效：' + ref + ' 原来的指示行已删除，不会指向补入同位置的新行。',
    };
  }
  const row = face.rows[index];
  const point = Array.isArray(project.points) ? project.points.find(item => item.id === row.to) : undefined;
  const zh = (row.copyZh ?? '').trim() || point?.zh || row.to;
  const en = (row.copyEn ?? '').trim() || point?.en || row.to;
  const station = sign.point;
  return {
    status: 'found', valid: true, ref, index,
    message: '引用对应 ' + parsed.signId + ' / ' + parsed.side + ' 面第 ' + (index + 1) + ' 行。',
    location: {
      signId: sign.id, side: parsed.side, rowId: row.id, index, station, to: row.to,
      arrow: row.arrow, distance: row.distance, copy: { zh, en },
    },
  };
}
