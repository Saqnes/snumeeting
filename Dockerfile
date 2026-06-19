# 가벼운 배포용 이미지 (의존성 없음)
FROM node:20-alpine
WORKDIR /app
COPY . .
ENV PORT=3000
EXPOSE 3000
# data.json을 볼륨에 두면 재배포해도 데이터가 유지됩니다.
VOLUME ["/app/data"]
ENV DATA_FILE=/app/data/data.json
CMD ["node", "server.js"]
