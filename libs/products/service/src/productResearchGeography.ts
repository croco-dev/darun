/*!
 * UNICODE LICENSE V3
 *
 * COPYRIGHT AND PERMISSION NOTICE
 *
 * Copyright © 2015-2024 Unicode, Inc.
 *
 * NOTICE TO USER: Carefully read the following legal agreement. BY
 * DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
 * SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
 * TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
 * DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a
 * copy of data files and any associated documentation (the "Data Files") or
 * software and any associated documentation (the "Software") to deal in the
 * Data Files or Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, and/or sell
 * copies of the Data Files or Software, and to permit persons to whom the
 * Data Files or Software are furnished to do so, provided that either (a)
 * this copyright and permission notice appear with all copies of the Data
 * Files or Software, or (b) this copyright and permission notice appear in
 * associated Documentation.
 *
 * THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
 * KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
 * THIRD PARTY RIGHTS.
 *
 * IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
 * BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
 * OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
 * WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
 * ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
 * FILES OR SOFTWARE.
 *
 * Except as contained in this notice, the name of a copyright holder shall
 * not be used in advertising or otherwise to promote the sale, use or other
 * dealings in these Data Files or Software without prior written
 * authorization of the copyright holder.
 *
 * SPDX-License-Identifier: Unicode-3.0
 */

// Geographic group members from CLDR 47, supplemental/territoryContainment.json.
// https://github.com/unicode-org/cldr-json/blob/47.0.0/cldr-json/cldr-core/supplemental/territoryContainment.json
const territoryMembers: Readonly<Record<string, string>> = {
  '002': '015 011 017 014 018',
  '003': '021 013 029',
  '005': 'AR BO BR BV CL CO EC FK GF GS GY PE PY SR UY VE',
  '009': '053 054 057 061 QO',
  '011': 'BF BJ CI CV GH GM GN GW LR ML MR NE NG SH SL SN TG',
  '013': 'BZ CR GT HN MX NI PA SV',
  '014': 'BI DJ ER ET IO KE KM MG MU MW MZ RE RW SC SO SS TF TZ UG YT ZM ZW',
  '015': 'DZ EG EH LY MA SD TN EA IC',
  '017': 'AO CD CF CG CM GA GQ ST TD',
  '018': 'BW LS NA SZ ZA',
  '019': '021 013 029 005',
  '021': 'BM CA GL PM US',
  '029': 'AG AI AW BB BL BQ BS CU CW DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI',
  '030': 'CN HK JP KP KR MN MO TW',
  '034': 'AF BD BT IN IR LK MV NP PK',
  '035': 'BN ID KH LA MM MY PH SG TH TL VN',
  '039': 'AD AL BA ES GI GR HR IT ME MK MT RS PT SI SM VA XK',
  '053': 'AU CC CX HM NF NZ',
  '054': 'FJ NC PG SB VU',
  '057': 'FM GU KI MH MP NR PW UM',
  '061': 'AS CK NU PF PN TK TO TV WF WS',
  '142': '145 143 030 034 035',
  '143': 'TM TJ KG KZ UZ',
  '145': 'AE AM AZ BH CY GE IL IQ JO KW LB OM PS QA SA SY TR YE',
  '150': '154 155 151 039',
  '151': 'BG BY CZ HU MD PL RO RU SK UA',
  '154': 'GG IM JE AX DK EE FI FO GB IE IS LT LV NO SE SJ CQ',
  '155': 'AT BE CH DE FR LI LU MC NL',
  '202': '011 017 014 018',
  '419': '013 029 005',
  EU: 'AT BE CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT SE SI SK BG RO',
  EZ: 'AT BE CY DE EE ES FI FR GR IE IT LT LU LV MT NL PT SI SK',
  QO: 'AQ AC CP DG TA',
};

const quotedRegionAliases = {
  EU: ['European Union', 'EU', '유럽연합'],
  FR: ['France', '프랑스'],
  DE: ['Germany', '독일'],
  '003': ['North America', '북미'],
  '005': ['South America', '남미'],
  US: ['United States', 'US', 'USA', '미국'],
  CA: ['Canada', '캐나다'],
  GB: ['United Kingdom', 'UK', '영국'],
  KR: ['South Korea', 'Korea', '한국', '대한민국'],
  JP: ['Japan', '일본'],
  '009': ['Oceania', '오세아니아'],
  AU: ['Australia', '호주'],
  NZ: ['New Zealand', '뉴질랜드'],
};

export const quotedResearchRegionLabels = Object.values(quotedRegionAliases).flat();

const display = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
const koreanDisplay = new Intl.DisplayNames('ko', { type: 'region', fallback: 'none' });
const letters = Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index));
const regionNameByCode = new Map<string, string>();
const regionCodeByName = new Map<string, string>();
const koreanLabels = new Set<string>();

function normalizedRegionLabel(label: string): string {
  return label
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^the /u, '');
}

for (const code of [...letters.flatMap(first => letters.map(last => first + last)), ...Object.keys(territoryMembers)]) {
  const label = code === 'ZZ' ? undefined : display.of(code);
  if (!label) continue;
  const name = normalizedRegionLabel(label);
  regionNameByCode.set(code, name);
  regionCodeByName.set(name, code);
  const koreanLabel = koreanDisplay.of(code);
  if (koreanLabel && /\p{Script=Hangul}/u.test(koreanLabel)) {
    koreanLabels.add(koreanLabel);
    regionCodeByName.set(normalizedRegionLabel(koreanLabel), code);
  }
}
for (const [code, aliases] of Object.entries(quotedRegionAliases)) {
  for (const alias of aliases) {
    regionCodeByName.set(normalizedRegionLabel(alias), code);
    if (/\p{Script=Hangul}/u.test(alias)) koreanLabels.add(alias);
  }
}
regionCodeByName.set('uae', 'AE');

export const koreanResearchRegionPattern = [...koreanLabels]
  .sort((first, second) => second.length - first.length)
  .map(label => label.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&'))
  .join('|');

export function canonicalResearchRegion(label: string): string | undefined {
  const code = regionCodeByName.get(normalizedRegionLabel(label));
  return code && regionNameByCode.get(code);
}

function territoriesOf(code: string): string[] {
  const members = territoryMembers[code];
  return members ? members.split(' ').flatMap(territoriesOf) : [code];
}

export function researchRegionIncludes(region: string, place: string): boolean {
  const scope = regionCodeByName.get(normalizedRegionLabel(region));
  const contained = regionCodeByName.get(normalizedRegionLabel(place));
  if (!scope || !contained) return region === place;
  if (scope === contained) return true;
  const members = new Set(territoriesOf(scope));
  return territoriesOf(contained).every(member => members.has(member));
}

export function researchRegionsOverlap(first: string, second: string): boolean {
  const left = regionCodeByName.get(normalizedRegionLabel(first));
  const right = regionCodeByName.get(normalizedRegionLabel(second));
  if (!left || !right) return first === second;
  if (left === right) return true;
  const members = new Set(territoriesOf(left));
  return territoriesOf(right).some(member => members.has(member));
}
