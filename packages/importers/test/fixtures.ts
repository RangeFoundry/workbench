// Synthetic exports: invented values and device IDs, layouts of the device exports.

const bom = '\uFEFF'
const nnbsp = '\u202F'

/** English ShotView export in fps; shot 1 flagged cold bore. */
export const shotViewEnglish = [
  `${bom}"Test load A 42.0gr"`,
  '#,SPEED (FPS),\u0394 AVG (FPS),KE (FT-LB),POWER FACTOR (KGR\u22C5FT/S),TIME,CLEAN BORE,COLD BORE,SHOT NOTES',
  `1, 2800.0, -2.0, , , 2:10:05${nnbsp}PM, , X, "" `,
  `2, 2810.5, 8.5, , , 2:10:31${nnbsp}PM, , , "" `,
  `3, 2795.5, -6.5, , , 2:10:58${nnbsp}PM, , , "" `,
  '-,,,,,,',
  'AVERAGE SPEED,2802.0,,,,,,,',
  'STD DEV,6.3,,,,,,,',
  'SPREAD,15.0,,,,,,,',
  'SESSION NOTE,"",,,,,,,',
  '-,,,,,,',
  `DATE, "March 3, 2026 at 2:09${nnbsp}PM",,,,,`,
  `All shots included in the calculations,,,,,,,${bom}`,
].join('\n')

/** German ShotView export in m/s with decimal commas; BOM before the header row; shot 1 flagged clean bore. */
export const shotViewGerman = [
  'Testladung B, 2,5g P100',
  `${bom}#,Tempo (MPS),\u0394 DURCHSCHNITT (MPS),KE (J),Leistungsfaktor (N\u22C5s),Zeit,\u00D6lschuss,Erstschuss,Schussnotizen`,
  `1,"850,5","1,5","1000,0","3,0",10:00:01${nnbsp},X,,`,
  `2,"848,0","-1,0","990,0","3,0",10:00:20${nnbsp},,,`,
  `3,"848,5","-0,5","992,0","3,0",10:00:41${nnbsp},,,`,
  '-,,,,,,',
  'AVERAGE SPEED,"849,0",,,,,',
  'STANDARDABWEICHUNG,"1,1",,,,,',
  'STREUUNG,"2,5",,,,,',
  'Trainingsnotiz,,,,,,',
  '-,,,,,,',
  'Datum,"M\u00C4RZ 04, 2026 10:00",,,,,',
  'Alle Sch\u00FCsse sind in den Berechnungen enthalten,,,,,,',
].join('\n')

/** RangeFoundry CSV template, comma-separated. */
export const template = [
  'string,velocity,velocityUnit,coldBore,excluded',
  '42.0 gr,2795,fps,yes,',
  '42.0 gr,2810,fps,,',
  '42.0 gr,2803,fps,,flyer',
  '42.5 gr,2831,fps,,',
].join('\n')

/** As a read workbook gives it, in fps: session name in row 1, title-case header, cells only in the columns that hold values, no `-` rows. */
export const shotViewSheetEnglish = {
  name: 'Test load A 08_Mar@14-09',
  rows: [
    ['Test load A 42.0gr'],
    [
      '#',
      'Speed (FPS)',
      '\u0394 AVG (FPS)',
      'KE (FT-LB)',
      'Power Factor (kgr\u22C5ft/s)',
      'Time',
      'Clean Bore',
      'Cold Bore',
      'Shot Notes',
    ],
    ['1', '2800.0', '-2.0', '', '', `2:10:05${nnbsp}PM`],
    ['2', '2810.5', '8.5', '', '', `2:10:31${nnbsp}PM`],
    ['3', '2795.5', '-6.5', '', '', `2:10:58${nnbsp}PM`],
    ['AVERAGE SPEED', '2802.0'],
    ['STD DEV', '6.3'],
    ['SPREAD', '15.0'],
    ['SESSION NOTE', ''],
    ['DATE', `March 8, 2026 at 2:09${nnbsp}PM`],
    ['All shots included in the calculations'],
  ],
}

/** German ShotView XLSX worksheet in m/s with decimal points, nothing above the header; shot 1 flagged cold bore. */
export const shotViewSheetGerman = {
  name: 'Load B',
  rows: [
    [
      '#',
      'Tempo (mps)',
      '\u0394 DURCHSCHNITT (mps)',
      'KE (J)',
      'Leistungsfaktor (N\u22C5s)',
      'Zeit',
      '\u00D6lschuss',
      'Erstschuss',
      'Schussnotizen',
    ],
    ['1', '850.5', '-0.5', '1000.0', '3.0', '10:00:01', '', 'X'],
    ['2', '851.5', '0.5', '1002.0', '3.0', '10:00:20'],
    ['AVERAGE SPEED', '851.0'],
    ['STANDARDABWEICHUNG', '0.5'],
    ['STREUUNG', '1.0'],
    ['TRAININGSNOTIZ', '0.0'],
    ['DATUM', '8. M\u00E4rz 2026 um 09:00'],
    ['Alle Sch\u00FCsse sind in den Berechnungen enthalten'],
  ],
}

/** LabRadar classic Report.csv: semicolons, decimal commas, `V0` in fps; the statistics block above the header names its own unit. */
export const labRadarClassic = [
  'sep=;',
  'Device ID;LBR-0000001;;',
  ';;;',
  'Series No;0007;;',
  'Total number of shots;0003;;',
  ';;;',
  'Units velocity;fps;;',
  'Units distances;m;;',
  ';;;',
  'Stats - Average;853,38;m/s;',
  'Stats - Highest;856,64;m/s;',
  'Stats - Lowest;852,07;m/s;',
  ';;;',
  'Shot ID;V0;V10;V20;Ke0;Proj. Weight;Date;Time',
  '0001;2800,00;2790,00;2780,00;3000;42;01-03-2026;10:00:01',
  '0002;2810,50;2800,50;2790,50;3020;42;01-03-2026;10:00:31',
  '0003;2795,50;2785,50;2775,50;2990;42;01-03-2026;10:00:58',
  ';;;',
].join('\r\n')

/** LabRadar LX export: commas, `V0.00m` in m/s; a statistics block after the shots in its own unit. */
export const labRadarLx = [
  'Device ID,LX-0000002',
  'Units velocity,m/s',
  'Shot ID,V0.00m,V25.00m,V50.00m,Date,Time',
  '1,850.5,845.0,840.0,2026-03-04,10:00:01',
  '2,848.0,843.0,838.0,2026-03-04,10:00:20',
  'Average,2786.9,fps',
  'Highest,2790.3,fps',
  'Lowest,2782.2,fps',
].join('\n')

/** MagnetoSpeed V3 LOG.CSV: padded cells, ft/sec in each shot row; series 2 deleted, without shots. */
export const magnetoSpeedV3 = [
  'Series, 1, Shots:, 2',
  'Min,2800, Max,2810',
  'Avg,2805 ,S-D, 5',
  'ES , 10',
  '',
  'Series,Shot,Speed',
  ' 1, 1, 2800, ft/sec',
  ' 1, 2, 2810, ft/sec',
  '',
  ',----,----,----',
  'Series, 2, Shots:, 0',
  ',----,----,----',
  'Series, 3, Shots:, 1',
  'Min,2795, Max,2795',
  'Series,Shot,Speed',
  ' 3, 1, 2795, ft/sec',
  ',----,----,----',
].join('\r\n')

/** MagnetoSpeed XFR app export in m/s: a date in the `Series` row, the name in `Notes`. */
export const magnetoSpeedXfr = [
  'Synced on:,2026-03-05 10:22',
  'Series,2026-03-05,Shots:,2',
  'Notes,Test load D',
  'Shot,Speed,Unit',
  '1,850,m/s',
  '2,848,m/s',
  '----,----,----',
].join('\n')

/** ProChrono export as ChronoPlotter reads it: a `Shot List` header row, then shot rows of nine cells, string name first and date and time last. */
export const proChrono = [
  'Shot List,Index,Velocity,Power Factor,Energy,Weight,Distance,Notes,Date Time',
  'Load A,1,2800,,,,,,2026-03-05 10:00:01',
  'Load A,2,2810,,,,,,2026-03-05 10:00:31',
  'Load B,1,2795,,,,,,2026-03-05 10:05:12',
].join('\r\n')

/** Athlon Rangecraft session saved as CSV: summary rows, then the shot table in m/s; shot 1 flagged cold bore. */
export const rangecraft = [
  'Cartridge: N/A',
  'Rifle: N/A',
  'Weather',
  'Projectile weight,178.0 gr',
  'Average velocity,778.6 MPS',
  'Standard deviation,2.2 MPS',
  'Extreme spread,4.4 MPS',
  'Session notes,Test load E',
  'SHOT #,SPEED (MPS),DEV/AVG (MPS),KE (J),POWER FACTOR,TIME,CLEAN BORE,COLD BORE,SHOT NOTES',
  '1,776.4,-2.2,3476.4,453.4,9:25 AM,,X,',
  '2,780.8,2.2,3515.9,455.9,9:26 AM,,,',
].join('\n')

/** ShotMarker export in fps over two days: string A with a sighter, string B a day later. */
export const shotMarker = [
  'ShotMarker Archived Data (generated Sep 21 2026)',
  'Exported 2 strings from Sep 12 of 145 total in archive',
  '',
  'Sep 12 2026,Test string A,#220 (),1887 x 1908,NRA Long Range FC at 1000y,134-3X,',
  ',time,tags,id,score,temp C,x mm,y mm,v fps,yaw deg, pitch deg,quality,xy_err',
  ',1:53.24 pm,sighter/incomplete,S1,6,28,542,207,2850,0.9,-1.7,,0,"sim_t(28,12892,9804);"',
  ',2:00.21 pm,incomplete,1,9,29,188,-81,2800,1.5,-2.1,,0,"sim_t(3496,4004,1663);"',
  ',2:01.27 pm,incomplete,2,X,30,-43,6,2810,1.4,-2.6,,0,"sim_t(1039,0,1250);"',
  '',
  'Sep 13 2026,Test string B,#220 (),1887 x 1908,NRA Long Range FC at 1000y,50-1X,',
  ',time,tags,id,score,temp C,x mm,y mm,v fps,yaw deg, pitch deg,quality,xy_err',
  ',10:00.10 am,,1,X,20,1,2,2795,0.1,0.2,,0,"sim_t(1,2,3);"',
].join('\n')

/** Kestrel LiNK data log, metric: the device block padded with commas, a unit row under the column names. */
export const kestrelMetric = [
  'Device Information:,,,,,,,',
  'Name:,WEATHER - 0000001,,,,,,',
  'Model:,5500L,,,,,,',
  'Serial:,0000001,,,,,,',
  'Firmware:,1.31,,,,,,',
  'LiNK Version:,1.04.04,,,,,,',
  ',,,,,,,',
  'Time,Temp,Wet Bulb Temp.,Rel. Hum.,Baro.,Altitude,Station P.,Wind Speed',
  'yyyy-MM-dd hh:mm:ss,Celsius,Celsius,%,mb,Meters,mb,m/s',
  '2026-04-22 16:23:00,18.8,11.8,46.3,849.7,1458,849.8,0',
  '2026-04-22 16:24:00,19.2,11.9,45.7,849.6,1458,849.6,2',
].join('\n')
