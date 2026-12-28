import { test } from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import { toCsv } from '../src/lib/csv.ts'

test('CSV uses a BOM and CRLF, and quotes commas, quotes and multiline cells', () => {
    const csv = toCsv([
        ['name', 'note', 'empty'],
        ['A, B', 'He said "hello"\r\nNext line', null],
    ])
    assert.equal(csv, '\uFEFFname,note,empty\r\n"A, B","He said ""hello""\r\nNext line",\r\n')
    assert.deepEqual(Papa.parse(csv.trimEnd()).data, [
        ['name', 'note', 'empty'],
        ['A, B', 'He said "hello"\r\nNext line', ''],
    ])
})

test('CSV protects formula-leading cells and retains ordinary values', () => {
    const values = ['=1', '+1', '-1', '@cmd', '\tcmd', '\rcmd', '  =1', 'normal', 0, false]
    const parsed = Papa.parse(toCsv([values]).slice(1)).data[0]
    assert.deepEqual(parsed, ["'=1", "'+1", "'-1", "'@cmd", "'\tcmd", "'\rcmd", "'  =1", 'normal', '0', 'false'])
})
