export const contentHtml = `<p>출처 <a href="https://example.com/docs?a=1&amp;b=2"><strong>설명서</strong></a></p>
<p><img src="https://example.com/screen.png" alt="검색 결과 화면"></p>
<ol start="3"><li><p>설치</p><ul><li>환경 확인</li></ul></li><li>실행</li></ol>
<p><code>a</code><code>\`&lt;img src=x onerror=alert(1)&gt;</code></p>
<h1><div><pre><code>&lt;script&gt;alert(3)&lt;/script&gt;</code></pre></div></h1>`;

export const tableHtml = `<table><tbody>
<tr><th><p>상품</p></th><th><p>가격</p></th></tr>
<tr><td><p>A | B</p></td><td><p><a href="https://example.com/price?currency=KRW|USD&amp;plan=free">무료 | Free</a></p></td></tr>
<tr><td><p><code>A\\|B</code></p></td><td><p>유료</p></td></tr>
</tbody></table>`;

export const mergedTableHtml = `<table><caption>플랜 비교</caption><tbody>
<tr><th rowspan="2">개인</th><td colspan="2"><p>무료</p><p><a href="https://example.com/docs">월 1회</a></p></td></tr>
<tr><td>모바일</td><td>웹</td></tr>
<tr><th>기업</th><td></td><td>유료</td></tr>
</tbody></table>`;

// Deliberately literal: the oracle must not use the production converter.
export const contentMarkdown = `출처 [**설명서**](https://example.com/docs?a=1&amp;b=2)

![검색 결과 화면](https://example.com/screen.png)

3. 설치

   * 환경 확인
4. 실행

\`\`a\`<img src=x onerror=alert(1)>\`\`

### \`<script>alert(3)</script>\``;
