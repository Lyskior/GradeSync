FROM node:22-bookworm-slim
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npm install --no-save --no-package-lock playwright@1.51.1 && npx playwright install --with-deps chromium
COPY browser-test.mjs /app/browser-test.mjs
RUN chown -R node:node /app /ms-playwright
USER node
EXPOSE 10000
CMD ["node","browser-test.mjs"]
