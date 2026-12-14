const XLSX = require('xlsx');
const fs = require('fs');

const workbook = XLSX.readFile('Aralık_2026_Yemek_v2.xlsx');
const rows = XLSX.utils.sheet_to_json(workbook.Sheets['TOPLU YEMEK KALORİ LİSTESİ'], {
  header: 1,
  defval: ''
}).slice(1);

const foods = rows
  .filter(row => row[0])
  .map(row => ({
    name: String(row[0]).trim(),
    gramaj: String(row[1]).trim(),
    kalori: Number(row[2]) || 0,
    karb: Number(row[3]) || 0,
    protein: Number(row[4]) || 0,
    yag: Number(row[5]) || 0
  }));

fs.writeFileSync('master-data.js', `window.MASTER_FOOD_LIST = ${JSON.stringify(foods, null, 2)};\n`);
