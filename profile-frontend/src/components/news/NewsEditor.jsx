import { useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, Strikethrough, Underline, Undo2 } from 'lucide-react';
import './news.css';

// เปิดเฉพาะรูปแบบที่ profile-backend/utils/newsInput.js เก็บไว้
const extensions = [StarterKit.configure({ heading: { levels: [2, 3] }, code: false, codeBlock: false, link: { openOnClick: false, defaultProtocol: 'https', protocols: ['mailto', 'tel'] } })];

const TOOLS = [
  { label: 'ตัวหนา', icon: Bold, active: ['bold'], run: (chain) => chain.toggleBold() },
  { label: 'ตัวเอียง', icon: Italic, active: ['italic'], run: (chain) => chain.toggleItalic() },
  { label: 'ขีดเส้นใต้', icon: Underline, active: ['underline'], run: (chain) => chain.toggleUnderline() },
  { label: 'ขีดฆ่า', icon: Strikethrough, active: ['strike'], run: (chain) => chain.toggleStrike() },
  { label: 'หัวข้อใหญ่', icon: Heading2, active: ['heading', { level: 2 }], run: (chain) => chain.toggleHeading({ level: 2 }) },
  { label: 'หัวข้อย่อย', icon: Heading3, active: ['heading', { level: 3 }], run: (chain) => chain.toggleHeading({ level: 3 }) },
  { label: 'รายการ', icon: List, active: ['bulletList'], run: (chain) => chain.toggleBulletList() },
  { label: 'รายการลำดับเลข', icon: ListOrdered, active: ['orderedList'], run: (chain) => chain.toggleOrderedList() },
  { label: 'ข้อความอ้างอิง', icon: Quote, active: ['blockquote'], run: (chain) => chain.toggleBlockquote() },
  { label: 'เส้นคั่น', icon: Minus, run: (chain) => chain.setHorizontalRule() },
];

/** ตัวแก้ไขเนื้อหาข่าว; value ใช้เป็นค่าเริ่มต้นเท่านั้น เปลี่ยนข่าวต้องเปลี่ยน key */
export default function NewsEditor({ value, onChange, labelledBy }) {
  const [link, setLink] = useState(null); // null = ปิดช่องลิงก์
  const [linkError, setLinkError] = useState('');
  const editor = useEditor({
    extensions,
    content: value,
    editorProps: { attributes: { class: 'news-content', role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': labelledBy } },
    onUpdate: ({ editor: current }) => onChange(current.isEmpty ? '' : current.getHTML()),
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => current && {
      active: TOOLS.map((tool) => Boolean(tool.active && current.isActive(...tool.active))),
      link: current.isActive('link'),
      undo: current.can().undo(),
      redo: current.can().redo(),
    },
  });
  if (!editor || !state) return <div className="news-editor min-h-[280px]" aria-busy="true" />;

  const applyLink = () => {
    const url = link.trim();
    const href = !url || /^(https?:\/\/|mailto:|tel:)/i.test(url) ? url : `https://${url}`;
    if (href && !URL.canParse(href)) { setLinkError('ลิงก์ไม่ถูกต้อง'); return; }
    const chain = editor.chain().focus().extendMarkRange('link');
    if (!href) chain.unsetLink().run();
    else if (editor.state.selection.empty && !state.link) chain.insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href } }] }).run();
    else chain.setLink({ href }).run();
    setLink(null);
  };
  const tool = (label, Icon, props) => <button key={label} type="button" title={label} aria-label={label} {...props}><Icon aria-hidden="true" /></button>;

  return (
    <div className="news-editor">
      <div className="news-editor-tools" role="toolbar" aria-label="จัดรูปแบบข้อความ" onMouseDown={(event) => event.preventDefault()}>
        {TOOLS.map((item, index) => tool(item.label, item.icon, { 'aria-pressed': state.active[index], onClick: () => item.run(editor.chain().focus()).run() }))}
        {tool('ลิงก์', Link2, { 'aria-pressed': state.link, onClick: () => { setLinkError(''); setLink(link === null ? editor.getAttributes('link').href || '' : null); } })}
        {tool('เลิกทำ', Undo2, { disabled: !state.undo, onClick: () => editor.chain().focus().undo().run() })}
        {tool('ทำซ้ำ', Redo2, { disabled: !state.redo, onClick: () => editor.chain().focus().redo().run() })}
      </div>
      {link !== null && (
        <div className="news-editor-link">
          <input
            autoFocus
            type="url"
            aria-label="ที่อยู่ลิงก์"
            className="news-input"
            placeholder="https://..."
            value={link}
            onChange={(event) => setLink(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); applyLink(); }
              if (event.key === 'Escape') { event.stopPropagation(); setLink(null); }
            }}
          />
          <button type="button" className="news-btn" onClick={applyLink}>{link.trim() || !state.link ? 'ใส่ลิงก์' : 'ลบลิงก์'}</button>
          {linkError && <p role="alert" className="w-full m-0 text-xs text-[var(--pf-danger)]">{linkError}</p>}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
