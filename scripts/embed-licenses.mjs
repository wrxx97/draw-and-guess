import { readFile, unlink, writeFile } from 'node:fs/promises'

const build = new URL('../dist/index.html', import.meta.url)
const licenseFile = new URL('../dist/licenses.md', import.meta.url)
const [html, licenses] = await Promise.all([readFile(build, 'utf8'), readFile(licenseFile, 'utf8')])
const notices = licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const portable = html.replace('</body>', '    <template id="third-party-licenses">\n' + notices + '\n</template>\n  </body>')

await writeFile(build, portable)
await unlink(licenseFile)
