# nginx-unprivileged runs as the nginx user rather than root, so it listens on
# 8080; compose maps the host's port 80 to it
FROM nginxinc/nginx-unprivileged:stable-alpine
COPY default.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080/tcp
CMD ["nginx", "-g", "daemon off;"]
