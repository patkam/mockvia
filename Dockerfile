FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"
COPY . .
RUN pnpm install --frozen-lockfile --filter "@mockvia/cli..." --filter mockvia-monorepo
RUN pnpm --filter "@mockvia/cli..." build
RUN pnpm --filter @mockvia/cli deploy --prod --legacy /cli

FROM node:26-alpine
RUN apk add --no-cache git openssh-client-default
COPY --from=build /cli/package.json /cli/README.md /opt/mockvia/
COPY --from=build /cli/dist /opt/mockvia/dist
COPY --from=build /cli/node_modules /opt/mockvia/node_modules
RUN chmod +x /opt/mockvia/dist/main.js && ln -s /opt/mockvia/dist/main.js /usr/local/bin/mockvia
ENV NODE_ENV=production \
    MOCKVIA_HOST=0.0.0.0 \
    MOCKVIA_PORT=4000 \
    MOCKVIA_CONTROL_PORT=4100
WORKDIR /project
USER node
EXPOSE 4000 4100
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=1s CMD ["mockvia", "health"]
ENTRYPOINT ["mockvia"]
CMD ["serve"]
