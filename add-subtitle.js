#!/usr/bin/env node3

/**
 * Video Subtitle - 自动给视频添加中文字幕
 * 
 * 用法: node add-subtitle.js <视频路径> [目标语言]
 * 示例: node add-subtitle.js /path/to/video.mp4 zh
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// 配置
const config = {
  venvPath: '/root/.openclaw/venv/bin',
  whisperModel: 'base',
  tempDir: '/tmp'
};

function log(msg) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function error(msg) {
  console.error(`[ERROR] ${msg}`);
  process.exit(1);
}

// 检查依赖
function checkDependencies() {
  log('检查依赖...');
  
  try {
    execSync('which ffmpeg', { stdio: 'ignore' });
  } catch {
    error('ffmpeg 未安装。请运行: apt-get install -y ffmpeg');
  }
  
  log('依赖检查通过');
}

// 语音识别 - 生成英文字幕
function transcribeAudio(videoPath) {
  log('开始语音识别...');
  
  const baseName = path.basename(videoPath, path.extname(videoPath));
  const srtPath = path.join(config.tempDir, `${baseName}.srt`);
  
  const script = `
from faster_whisper import WhisperModel

def format_time(seconds):
    hrs = int(seconds // 3600)
    mins = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    millis = int((seconds % 1) * 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{millis:03d}"

model = WhisperModel("${config.whisperModel}", device="cpu", compute_type="int8")
segments, info = model.transcribe("${videoPath.replace(/"/g, '\\"')}", language="en")

with open("${srtPath.replace(/"/g, '\\"')}", "w", encoding="utf-8") as f:
    for i, segment in enumerate(segments):
        start = format_time(segment.start)
        end = format_time(segment.end)
        text = segment.text.strip()
        f.write(f"{i+1}\\n")
        f.write(f"{start} --> {end}\\n")
        f.write(f"{text}\\n\\n")

print(f"Generated {i+1} subtitle segments")
`;

  try {
    execSync(`${config.venvPath}/python3 -c "${script.replace(/\n/g, ' ')}"`, { 
      stdio: 'inherit',
      timeout: 300
    });
  } catch (e) {
    error('语音识别失败');
  }
  
  log('语音识别完成');
  return srtPath;
}

// 翻译字幕
function translateSubtitle(srtPath, targetLang = 'zh') {
  log('开始翻译字幕...');
  
  const baseName = path.basename(srtPath, '.srt');
  const translatedPath = srtPath.replace('.srt', `_${targetLang}.srt`);
  
  const script = `
import translators as ts

with open("${srtPath.replace(/"/g, '\\"')}", "r", encoding="utf-8") as f:
    content = f.read()

translated = ts.translate_text(content, translator='google', from_language='en', to_language='${targetLang}')

with open("${translatedPath.replace(/"/g, '\\"')}", "w", encoding="utf-8") as f:
    f.write(translated)

print("Translation complete")
`;

  try {
    execSync(`${config.venvPath}/python3 -c "${script.replace(/\n/g, ' ')}"`, { 
      stdio: 'inherit',
      timeout: 120
    });
  } catch (e) {
    error('翻译失败');
  }
  
  // 清理字幕格式
  try {
    const script2 = `
with open("${translatedPath.replace(/"/g, '\\"')}", "r", encoding="utf-8") as f:
    lines = f.readlines()

cleaned = [line.strip() + "\\n" for line in lines]

with open("${translatedPath.replace(/"/g, '\\"')}", "w", encoding="utf-8") as f:
    f.writelines(cleaned)
`;
    execSync(`${config.venvPath}/python3 -c "${script2.replace(/\n/g, ' ')}"`, { stdio: 'ignore' });
  } catch (e) {
    // 忽略格式清理错误
  }
  
  log('翻译完成');
  return translatedPath;
}

// 烧录字幕进视频
function burnSubtitle(videoPath, srtPath) {
  log('开始烧录字幕...');
  
  const baseName = path.basename(videoPath, path.extname(videoPath));
  const outputPath = path.join(
    path.dirname(videoPath), 
    `${baseName}_subtitled${path.extname(videoPath)}`
  );
  
  const cmd = `ffmpeg -i "${videoPath}" -vf "subtitles=${srtPath}" -c:a copy "${outputPath}" -y`;
  
  try {
    execSync(cmd, { stdio: 'inherit', timeout: 300 });
  } catch (e) {
    error('字幕烧录失败');
  }
  
  log(`输出文件: ${outputPath}`);
  return outputPath;
}

// 主函数
function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log(`
Video Subtitle - 自动给视频添加中文字幕

用法: node add-subtitle.js <视频路径> [目标语言]

示例:
  node add-subtitle.js /path/to/video.mp4
  node add-subtitle.js /path/to/video.mp4 zh
  node add-subtitle.js /path/to/video.mp4 ja
`);
    process.exit(0);
  }
  
  const videoPath = args[0];
  const targetLang = args[1] || 'zh';
  
  if (!fs.existsSync(videoPath)) {
    error(`视频文件不存在: ${videoPath}`);
  }
  
  log(`处理视频: ${videoPath}`);
  log(`目标语言: ${targetLang}`);
  
  checkDependencies();
  
  const srtPath = transcribeAudio(videoPath);
  const translatedPath = translateSubtitle(srtPath, targetLang);
  const outputPath = burnSubtitle(videoPath, translatedPath);
  
  log('✅ 完成！');
  console.log(`\n输出视频: ${outputPath}`);
  console.log(`字幕文件: ${translatedPath}`);
}

main();
