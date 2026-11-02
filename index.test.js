const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const html = readFileSync(join(__dirname, 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// Chạy script thật của trang với DOM và CodeMirror tối giản, không cần CDN.
function createPage() {
    const elements = {};
    const options = [];
    for (const match of html.matchAll(/<input\b([^>]+)>/g)) {
        const attributes = match[1];
        const element = {
            id: attributes.match(/id="([^"]+)"/)?.[1],
            value: attributes.match(/value="([^"]+)"/)?.[1],
            checked: /\bchecked\b/.test(attributes),
            addEventListener(event, handler) { this[event] = handler; }
        };
        if (element.id) elements[element.id] = element;
        options.push(element);
    }
    for (const id of ['leftEditor', 'rightEditor', 'inputText', 'editorSection']) {
        elements[id] = { id, value: '', style: {} };
    }

    const editors = {};
    const context = vm.createContext({
        document: {
            getElementById: id => elements[id],
            getElementsByName: () => options.filter(option => option.value),
            querySelectorAll: () => options
        },
        CodeMirror: {
            fromTextArea(element, settings) {
                const handlers = {};
                const editor = {
                    value: '',
                    settings: { ...settings },
                    getValue() { return this.value; },
                    setValue(value) {
                        this.value = value;
                        if (handlers.change) handlers.change(this);
                    },
                    on(event, handler) { handlers[event] = handler; },
                    operation(callback) { callback(); },
                    lineCount() { return this.value.split('\n').length; },
                    addLineClass() {},
                    removeLineClass() {},
                    setOption(name, value) { this.settings[name] = value; },
                    getScrollInfo() { return { left: 0, top: 0 }; },
                    scrollTo() {},
                    refresh() {}
                };
                editors[element.id] = editor;
                return editor;
            }
        },
        setTimeout: callback => callback()
    });
    vm.runInContext(script, context);

    return {
        elements,
        left: editors.leftEditor,
        right: editors.rightEditor,
        toggle(id, checked) {
            elements[id].checked = checked;
            elements[id].change();
        },
        format(text) {
            elements.inputText.value = text;
            context.formatText();
            return editors.rightEditor.getValue();
        }
    };
}

test('Mặc định giữ nguyên cách định dạng cũ', () => {
    const page = createPage();
    assert.equal(page.elements.chkNewlineAfterPeriod.checked, false);
    assert.equal(page.format('xin chào. câu tiếp theo'), 'Xin chào. Câu tiếp theo.');
});

test('Xuống dòng sau dấu chấm, kể cả khi không có khoảng trắng', () => {
    const page = createPage();
    page.toggle('chkNewlineAfterPeriod', true);
    assert.equal(page.format('xin chào.câu hai.   câu ba.'), 'Xin chào.\nCâu hai.\nCâu ba.');
    assert.equal(page.left.getValue(), 'xin chào.câu hai.   câu ba.');
    assert.equal(page.right.settings.lineWrapping, false);
});

test('Không thêm dòng trống ở cuối hoặc nhân đôi dòng đã có', () => {
    const page = createPage();
    page.toggle('chkNewlineAfterPeriod', true);
    assert.equal(page.format('câu một.\n\ncâu hai.\n'), 'Câu một.\nCâu hai.');
    assert.equal(page.format('một câu.'), 'Một câu.');
    assert.equal(page.format('chờ... tiếp… hết.'), 'Chờ.\nTiếp.\nHết.');
});

test('Hoạt động khi tắt thêm chấm cuối câu và viết hoa đầu câu', () => {
    const page = createPage();
    page.toggle('chkNewlineAfterPeriod', true);
    page.toggle('chkAddPeriod', false);
    page.toggle('chkCapitalize', false);
    assert.equal(page.format('CÂU MỘT. CÂU HAI'), 'câu một.\ncâu hai');
    assert.equal(page.format('không có dấu chấm'), 'không có dấu chấm');
});

test('Bật, tắt và sửa bản gốc đều cập nhật kết quả tức thì', () => {
    const page = createPage();
    page.format('câu một. câu hai.');
    page.toggle('chkNewlineAfterPeriod', true);
    assert.equal(page.right.getValue(), 'Câu một.\nCâu hai.');
    page.left.setValue('câu mới. câu khác.');
    assert.equal(page.right.getValue(), 'Câu mới.\nCâu khác.');
    page.toggle('chkNewlineAfterPeriod', false);
    assert.equal(page.right.getValue(), 'Câu mới. Câu khác.');
    page.left.setValue('');
    assert.equal(page.right.getValue(), '');
});

test('Hai tùy chọn chia đoạn loại trừ nhau ngay cả trước khi nhập văn bản', () => {
    const page = createPage();
    page.toggle('chkSinglePara', true);
    page.toggle('chkNewlineAfterPeriod', true);
    assert.equal(page.elements.chkSinglePara.checked, false);
    assert.equal(page.format('câu một.\ncâu hai.'), 'Câu một.\nCâu hai.');
    page.toggle('chkSinglePara', true);
    assert.equal(page.elements.chkNewlineAfterPeriod.checked, false);
    assert.equal(page.right.getValue(), 'Câu một. Câu hai.');
    assert.equal(page.right.settings.lineWrapping, true);
    page.toggle('chkNewlineAfterPeriod', true);
    assert.equal(page.elements.chkSinglePara.checked, false);
    assert.equal(page.right.getValue(), 'Câu một.\nCâu hai.');
    assert.equal(page.right.settings.lineWrapping, false);
});