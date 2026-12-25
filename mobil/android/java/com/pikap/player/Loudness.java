package com.pikap.player;

import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Şarkının ortalama ses düzeyini ölçer. Tamamı değil, eşit aralıklı kısa bölümleri çözülür. */
final class Loudness {
    private static final int PARTS = 8;
    private static final long PART_US = 2_500_000, WAIT_US = 10_000;

    private Loudness() {}

    /** dB (0 en yüksek); şarkı neredeyse sessizse NaN. */
    static double measure(String path) throws IOException {
        MediaExtractor source = new MediaExtractor();
        MediaCodec codec = null;
        try {
            source.setDataSource(path);
            MediaFormat format = null;
            for (int i = 0; i < source.getTrackCount() && format == null; i++) {
                MediaFormat candidate = source.getTrackFormat(i);
                if (!candidate.getString(MediaFormat.KEY_MIME).startsWith("audio/")) continue;
                source.selectTrack(i);
                format = candidate;
            }
            if (format == null) throw new IOException("Ses bulunamadı");
            long duration = format.containsKey(MediaFormat.KEY_DURATION) ? format.getLong(MediaFormat.KEY_DURATION) : 0;
            codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME));
            codec.configure(format, null, null, 0);
            codec.start();
            double[] energies = new double[PARTS];
            for (int i = 0; i < PARTS; i++) {
                if (i > 0) codec.flush();
                source.seekTo(duration * (2 * i + 1) / (2 * PARTS), MediaExtractor.SEEK_TO_CLOSEST_SYNC);
                energies[i] = part(source, codec);
                if (duration < PART_US) break; // Çok kısa ses tek bölümdür.
            }
            return level(energies);
        } catch (IllegalStateException | IllegalArgumentException error) {
            throw new IOException(error);
        } finally {
            if (codec != null) codec.release();
            source.release();
        }
    }

    /** Bir bölümün ortalama enerjisi (0–1). */
    private static double part(MediaExtractor source, MediaCodec codec) {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        double sum = 0;
        long count = 0, end = -1, deadline = System.nanoTime() + 5_000_000_000L;
        boolean fed = false;
        while (System.nanoTime() < deadline) {
            if (!fed) {
                int input = codec.dequeueInputBuffer(WAIT_US);
                if (input >= 0) {
                    int size = source.readSampleData(codec.getInputBuffer(input), 0);
                    long time = source.getSampleTime();
                    if (end < 0) end = time + PART_US;
                    fed = size < 0 || time > end;
                    codec.queueInputBuffer(input, 0, fed ? 0 : size, Math.max(0, time), fed ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0);
                    if (!fed) source.advance();
                }
            }
            int output = codec.dequeueOutputBuffer(info, WAIT_US);
            if (output < 0) continue;
            ByteBuffer data = codec.getOutputBuffer(output);
            if (data != null && info.size > 0) {
                data.position(info.offset).limit(info.offset + info.size);
                MediaFormat format = codec.getOutputFormat(output);
                int encoding = format.containsKey(MediaFormat.KEY_PCM_ENCODING) ? format.getInteger(MediaFormat.KEY_PCM_ENCODING) : AudioFormat.ENCODING_PCM_16BIT;
                data = data.slice().order(ByteOrder.nativeOrder());
                if (encoding == AudioFormat.ENCODING_PCM_16BIT) {
                    while (data.remaining() >= 2) { double value = data.getShort() / 32768.0; sum += value * value; count++; }
                } else if (encoding == AudioFormat.ENCODING_PCM_FLOAT) {
                    while (data.remaining() >= 4) { double value = data.getFloat(); sum += value * value; count++; }
                } else throw new IllegalStateException("Bilinmeyen ses biçimi: " + encoding);
            }
            codec.releaseOutputBuffer(output, false);
            if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
        }
        return count == 0 ? 0 : sum / count;
    }

    /** Sessiz girişler ve aralar ortalamayı düşürmesin: en güçlü bölümden 15 dB'den fazla alçak kalanlar sayılmaz. */
    static double level(double[] energies) {
        double loudest = 0, sum = 0;
        for (double energy : energies) loudest = Math.max(loudest, energy);
        if (loudest < 1e-7) return Double.NaN;
        int count = 0;
        for (double energy : energies) if (energy > loudest * 0.0316) { sum += energy; count++; }
        return 10 * Math.log10(sum / count);
    }
}
