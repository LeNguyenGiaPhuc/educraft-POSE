import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'
import { StudentSourceLink, StudentSourceDialogView } from '../../../../../../frontend/src/features/student/sources/StudentSourceDialog'

it('opens a citation in place without dropping chat, class, session or result scope', () => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/practice?session=s&class=history&assistant=open&view=results']}>
    <StudentSourceLink segmentId="source-id">Trang 3</StudentSourceLink>
  </MemoryRouter>)
  expect(html).toContain('/student/practice?session=s&amp;class=history&amp;assistant=open&amp;view=results&amp;citation=source-id')
  expect(html).toContain('Trang 3')
})

const source = {
  segmentId: 's1', lesson: { id: 'l1', title: 'Đại Việt' }, material: { id: 'm1', name: 'Lịch sử.pdf' },
  version: { id: 'v1', number: 1 }, position: { type: 'PAGE', index: 3, label: 'Trang 3' }, content: 'Bằng chứng đã dùng ở V1',
}
const callbacks = { onClose() {}, onRetry() {}, onDownload() {} }
it('renders exact source version, location and content while keeping file errors separate', () => {
  const html = renderToStaticMarkup(<StudentSourceDialogView {...callbacks} source={source} error="" downloading={false} downloadError="Tệp không còn khả dụng" />)
  for (const text of ['Phiên bản 1', 'Trang 3', source.content, source.material.name, 'Tệp không còn khả dụng', 'Tải bản nguồn này']) expect(html).toContain(text)
  expect(html).not.toContain('storage_key')
  expect(html).toContain('type="button"')
})
it('has distinct loading and read-error states, with retry on failure', () => {
  const loading = renderToStaticMarkup(<StudentSourceDialogView {...callbacks} source={null} error="" downloading={false} downloadError="" />)
  expect(loading).toContain('Đang tải nguồn học liệu')
  expect(loading).not.toContain('Thử lại')
  const failed = renderToStaticMarkup(<StudentSourceDialogView {...callbacks} source={null} error="Không có quyền xem nguồn này" downloading={false} downloadError="" />)
  expect(failed).toContain('Không có quyền xem nguồn này')
  expect(failed).toContain('Thử lại')
  expect(failed).not.toContain('Tải bản nguồn này')
})
