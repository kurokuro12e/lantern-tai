# joins the cuts, adds the sound, writes the phone files
cd /tmp/op/out; O="s1 s2 s3a s3b s3c s4a s4b fox1 foxl fox2 don1 don2 sara1 sara2 ten1 ten2 gan1 gan2 his1 his2 c1 c2 c3a c3b c4 c5 c6 c7 c8 t1"; : > list.txt; for i in $O; do echo "file 'fin/$i.mkv'" >> list.txt; done
enc() { ffmpeg -y -loglevel error -f concat -safe 0 -i list.txt -i ../music2/opening.wav -map 0:v -map 1:a -vf "$2format=yuv420p" -c:v libx264 -profile:v high -level 4.1 -preset $5 -crf $3 -maxrate $4 -bufsize 9M -g 60 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 160k -movflags +faststart -t 72 $1; ls -la $1; }
enc opening.mp4 "hqdn3d=1.2:1.2:5:5," 26 4.4M medium & enc opening-720.mp4 "hqdn3d=1:1:4:4,scale=720:1280:flags=lanczos," 26 2.2M medium & wait
